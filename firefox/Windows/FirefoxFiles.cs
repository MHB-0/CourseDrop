using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Runtime.InteropServices;
using System.Collections.Generic;
using System.Web.Script.Serialization;

public sealed class Message {
    public string action {get;set;}
    public string[] parts {get;set;}
    public string hash {get;set;}
    public string token {get;set;}
    public long size {get;set;}
    public string data {get;set;}
}

// One Firefox native port per operation. No network, shell command or service.
internal static class FirefoxFiles {
    const string Extension = "coursedrop-cfbab2aeaa98475980e0e2c36204d85e@coursedrop.local";
    const long Limit = 200L*1024*1024;
    static readonly JavaScriptSerializer Json=new JavaScriptSerializer();
    static string root,token,temporary,finalName;
    static FileStream outputFile;
    static Message start;
    static List<string> list;
    static int next;
    static bool incomplete;
    [DllImport("ole32.dll")] static extern int CoInitializeEx(IntPtr reserved, uint mode);
    [DllImport("ole32.dll")] static extern void CoUninitialize();
    [DllImport("shell32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    static extern int SHParseDisplayName(string file, IntPtr context, out IntPtr pidl, uint attrs, IntPtr result);
    [DllImport("shell32.dll", ExactSpelling=true)]
    static extern int SHOpenFolderAndSelectItems(IntPtr pidl, uint count, IntPtr children, uint flags);
    const string Docs = " pdf epub mobi azw3 doc docx dotx rtf odt pages ppt pptx pps ppsx potx odp key xls xlsx ods numbers csv tsv jpg jpeg png gif bmp webp tif tiff heic mp3 m4a ogg wav mp4 m4v mov webm mkv avi zip 7z rar tar gz bz2 xz stl dwg dxf step sldprt pkt pka circ drawio vsdx psd fig mat mlx slx sav sps dta rdata pcap pcapng ";
    const string Text = " dat txt log md tex bib ipynb json xml yaml yml sql c cpp cs h hpp java py m r v vhd sv ino asm s ";
    static readonly Regex Device = new Regex(@"^(con|nul|prn|aux|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3]) *(?:\.|$)",RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    static void SafePath(string path) {
        if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)
            throw new InvalidDataException();
    }
    static void Reveal(string path) {
        Marshal.ThrowExceptionForHR(CoInitializeEx(IntPtr.Zero,2));
        IntPtr pidl=IntPtr.Zero;
        try{
            Marshal.ThrowExceptionForHR(SHParseDisplayName(path,IntPtr.Zero,out pidl,0,IntPtr.Zero));
            Marshal.ThrowExceptionForHR(SHOpenFolderAndSelectItems(pidl,0,IntPtr.Zero,0));
        }finally{
            if(pidl!=IntPtr.Zero)Marshal.FreeCoTaskMem(pidl);
            CoUninitialize();
        }
    }
    static void Require(bool ok){if(!ok)throw new InvalidDataException();}
    static string Hash(Stream input){
        using(var sha=SHA256.Create())return BitConverter.ToString(sha.ComputeHash(input)).Replace("-","").ToLowerInvariant();
    }
    static string Fingerprint(string path,long expected){
        SafePath(path);
        using(var input=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read)){
            if(input.Length>Limit || (expected>=0 && input.Length!=expected))return null;
            return Hash(input);
        }
    }
    static void CheckRoot(){
        Require(Regex.IsMatch(root,@"^[A-Za-z]:\\") && root.Length>3 && Path.GetFullPath(root)==root && Directory.Exists(root));
        for(DirectoryInfo d=new DirectoryInfo(root);d!=null;d=d.Parent)SafePath(d.FullName);
    }
    static void Part(string part){
        Require(!String.IsNullOrEmpty(part) && part.Length<=255 && part.TrimEnd(' ','.')==part &&
            part.IndexOfAny(Path.GetInvalidFileNameChars())<0 && !Device.IsMatch(part));
    }
    static void CheckFolders(string[] parts,int count){
        Require(count>=1 && count<=5);
        for(int i=0;i<count;i++){
            string part=parts[i];
            Part(part);
            Require(part.Length<=104 && part.Trim()==part && !part.StartsWith(".") && !part.Contains("..") &&
                !Regex.IsMatch(part,@"[\u007f\u202a-\u202e\u2066-\u2069]"));
        }
    }
    static object CreateFolders(Message m){
        CheckRoot();
        Require(m.parts!=null && m.parts.Length>=2);
        CheckFolders(m.parts,m.parts.Length);
        string path=root;
        foreach(string part in m.parts){
            path=Path.GetFullPath(Path.Combine(path,part));
            Require(path.StartsWith(root+"\\",StringComparison.OrdinalIgnoreCase));
            Directory.CreateDirectory(path);
            SafePath(path);
        }
        return new {ok=true};
    }
    static string Resolve(Message m,bool create){
        CheckRoot();
        Require(m.parts!=null && m.parts.Length>=1 && m.parts.Length<=64 && Regex.IsMatch(m.hash??"", @"\A[a-f0-9]{64}\z"));
        if(create){
            // One course and up to four user-selected folder levels, then the file.
            Require(m.parts.Length>=2 && m.parts.Length<=6 && m.size>0 && m.size<=Limit);
            CheckFolders(m.parts,m.parts.Length-1);
        }
        string path=root;
        foreach(string part in m.parts)Part(part);
        string ext=Path.GetExtension(m.parts[m.parts.Length-1]).TrimStart('.').ToLowerInvariant();
        Require(Regex.IsMatch(ext,@"\A[a-z0-9]{1,12}\z") && (Docs.Contains(" "+ext+" ")||Text.Contains(" "+ext+" ")));
        for(int i=0;i<m.parts.Length;i++){
            path=Path.GetFullPath(Path.Combine(path,m.parts[i]));
            Require(path.StartsWith(root+"\\",StringComparison.OrdinalIgnoreCase));
            if(create && i==m.parts.Length-1)break;
            if(create)Directory.CreateDirectory(path);
            SafePath(path);
        }
        return path;
    }
    static object Start(Message m){
        string desired=Resolve(m,true);
        string dir=Path.GetDirectoryName(desired);
        string stem=Path.GetFileNameWithoutExtension(desired),ext=Path.GetExtension(desired);
        string free=null;
        // Look through numbered copies even if an earlier copy has been removed.
        foreach(string existing in Directory.EnumerateFiles(dir)){
            string name=Path.GetFileName(existing);
            if(!Regex.IsMatch(name,@"\A"+Regex.Escape(stem)+@"(?: \([0-9]+\))?"+Regex.Escape(ext)+@"\z",RegexOptions.IgnoreCase | RegexOptions.CultureInvariant))continue;
            if(Fingerprint(existing,m.size)==m.hash)return new {ok=true,matched=true,filename=name};
        }
        for(int i=0;i<10000;i++){
            string candidate=i==0?desired:Path.Combine(dir,stem+" ("+i+")"+ext);
            if(!File.Exists(candidate) && !Directory.Exists(candidate)){free=candidate;break;}
        }
        Require(free!=null);
        string temp=Path.Combine(dir,".coursedrop-"+Guid.NewGuid().ToString("N")+".tmp");
        outputFile=new FileStream(temp,FileMode.CreateNew,FileAccess.ReadWrite,FileShare.None);
        temporary=temp;finalName=free;start=m;
        return new {ok=true,matched=false};
    }
    static object Finish(){
        Require(outputFile.Length==start.size);
        outputFile.Flush(true);outputFile.Position=0;
        Require(Hash(outputFile)==start.hash);
        Resolve(start,true);
        outputFile.Dispose();outputFile=null;
        SafePath(temporary);
        File.Move(temporary,finalName);
        temporary=null;
        return new {ok=true,matched=false,filename=Path.GetFileName(finalName)};
    }
    static void Walk(string dir,int depth){
        if(depth>62 || list.Count>=30000){incomplete=true;return;}
        try{
            SafePath(dir);
            foreach(string p in Directory.EnumerateFileSystemEntries(dir)){
                if(list.Count>=30000){incomplete=true;return;}
                try{
                    var a=File.GetAttributes(p);
                    if((a&FileAttributes.ReparsePoint)!=0){incomplete=true;continue;}
                    if((a&FileAttributes.Directory)!=0)Walk(p,depth+1);
                    else if(!Regex.IsMatch(Path.GetFileName(p),@"^\.coursedrop-[0-9a-f]{32}\.tmp$"))list.Add(p);
                }catch(IOException){incomplete=true;}catch(UnauthorizedAccessException){incomplete=true;}
            }
        }catch(IOException){incomplete=true;}catch(UnauthorizedAccessException){incomplete=true;}
    }
    static object Page(){
        var rows=new List<object>();
        while(rows.Count<48 && next<list.Count){
            string path=list[next++],relative=path.Substring(root.Length+1);
            string[] parts=relative.Split('\\');
            string name=parts[parts.Length-1];
            Array.Resize(ref parts,parts.Length-1);
            bool unreadable=false;
            string hash=null;
            try{
                string dir=root;CheckRoot();
                foreach(string part in parts){dir=Path.Combine(dir,part);SafePath(dir);}
                hash=Fingerprint(path,-1);
            }catch(IOException){unreadable=true;}catch(UnauthorizedAccessException){unreadable=true;}
            if(unreadable)incomplete=true;
            rows.Add(new {parts=parts,name=name,hash=hash,unreadable=unreadable});
        }
        return new {ok=true,rows=rows,total=list.Count,done=next>=list.Count,incomplete=incomplete};
    }
    static object Open(Message m){
        string path=Resolve(m,false);
        if(m.hash!=Fingerprint(path,-1))return new {ok=false,error="This file changed. Refresh the folder first."};
        string ext=Path.GetExtension(path).TrimStart('.').ToLowerInvariant();
        if(m.action=="show")Reveal(path);
        else if(Text.Contains(" "+ext+" ")){
            Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"notepad.exe"),"\""+path+"\"") {
                WorkingDirectory=Environment.SystemDirectory,UseShellExecute=false
            });
        }else{
            Process.Start(new ProcessStartInfo(path) {
                WorkingDirectory=Environment.SystemDirectory,UseShellExecute=true,Verb="open"
            });
        }
        return new {ok=true};
    }
    static object Dispatch(Message m){
        Require(m!=null);
        if(list!=null){Require(m.action=="more");return Page();}
        if(start!=null){
            Require(outputFile!=null);
            if(m.action=="finish")return Finish();
            Require(m.action=="chunk" && !String.IsNullOrEmpty(m.data) && m.data.Length<=262144);
            byte[] data=Convert.FromBase64String(m.data);
            Require(outputFile.Position+data.Length<=start.size);
            outputFile.Write(data,0,data.Length);
            return new {ok=true};
        }
        if(m.action=="info")return new {ok=true,name=Path.GetFileName(root),token=token,layouts=true,createFolders=true};
        Require(m.token==token);
        switch(m.action){
            case "mkdir":return CreateFolders(m);
            case "start":return Start(m);
            case "scan":list=new List<string>();Walk(root,0);return Page();
            case "show":case "open":return Open(m);
            default:throw new InvalidDataException();
        }
    }
    static void Reply(BinaryWriter writer,object value){
        byte[] data=Encoding.UTF8.GetBytes(Json.Serialize(value));
        Require(data.Length<=1024*1024);
        writer.Write(data.Length);writer.Write(data);writer.Flush();
    }
    static void Serve(string[] args,BinaryWriter writer){
        string home=AppDomain.CurrentDomain.BaseDirectory;
        Require(args.Length>=2 && args[1]==Extension &&
            String.Equals(Path.GetFullPath(args[0]),Path.Combine(home,"host.json"),StringComparison.OrdinalIgnoreCase));
        string[] config=File.ReadAllLines(Path.Combine(home,"binding.txt"),Encoding.UTF8);
        Require(config.Length==2 && Regex.IsMatch(config[0],@"\A[a-f0-9]{32}\z"));
        token=config[0];root=config[1];CheckRoot();
        using(var reader=new BinaryReader(Console.OpenStandardInput())){
            while(true){
                int length=reader.ReadInt32();
                Require(length>=2 && length<=300000);
                byte[] bytes=reader.ReadBytes(length);
                Require(bytes.Length==length);
                Message m=Json.Deserialize<Message>(Encoding.UTF8.GetString(bytes));
                Reply(writer,Dispatch(m));
            }
        }
    }
    [STAThread] static void Main(string[] args){
        try{
            using(var writer=new BinaryWriter(Console.OpenStandardOutput())){
                try{Serve(args,writer);}
                catch(EndOfStreamException){}
                catch(UnauthorizedAccessException){Reply(writer,new {ok=false,error="FOLDER"});}
                catch(InvalidDataException){Reply(writer,new {ok=false,error="FOLDER"});}
                catch(IOException e){Reply(writer,new {ok=false,error=(e.HResult & 65535)==112?"DISK":"Windows could not access the file. Check the folder and retry."});}
                catch(Exception){Reply(writer,new {ok=false,error="The Windows helper could not finish the request."});}
            }
        }catch(IOException){}
        finally{
            if(outputFile!=null)outputFile.Dispose();
            if(temporary!=null)try{File.Delete(temporary);}catch(IOException){}catch(UnauthorizedAccessException){}
        }
    }
}
