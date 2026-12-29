using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

// One Chrome message per invocation. No listener, network or background service.
[DataContract]
internal sealed class FileRequest {
    [DataMember(IsRequired=true)] public string action {get;set;}
    [DataMember(IsRequired=true)] public string root {get;set;}
    [DataMember(IsRequired=true)] public string[] parts {get;set;}
    [DataMember(IsRequired=true)] public string hash {get;set;}
}
internal static class FileActions {
    [DllImport("ole32.dll")] static extern int CoInitializeEx(IntPtr reserved, uint mode);
    [DllImport("ole32.dll")] static extern void CoUninitialize();
    [DllImport("shell32.dll", CharSet=CharSet.Unicode, ExactSpelling=true)]
    static extern int SHParseDisplayName(string file, IntPtr context, out IntPtr pidl, uint attrs, IntPtr result);
    [DllImport("shell32.dll", ExactSpelling=true)]
    static extern int SHOpenFolderAndSelectItems(IntPtr pidl, uint count, IntPtr children, uint flags);
    const string Docs = " pdf epub mobi azw3 doc docx dotx rtf odt pages ppt pptx pps ppsx potx odp key xls xlsx ods numbers csv tsv jpg jpeg png gif bmp webp tif tiff heic mp3 m4a ogg wav mp4 m4v mov webm mkv avi zip 7z rar tar gz bz2 xz stl dwg dxf step sldprt pkt pka circ drawio vsdx psd ai fig mat mlx slx sav sps dta rdata pcap pcapng ";
    const string Text = " txt log md tex bib ipynb json xml yaml yml sql c cpp cs h hpp java py m r v vhd sv ino asm s ";
    static readonly Regex Device = new Regex(@"^(con|nul|prn|aux|com[0-9\u00b9\u00b2\u00b3]|lpt[0-9\u00b9\u00b2\u00b3]) *(?:\.|$)",RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    static void SafePath(string path) {
        if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)
            throw new InvalidDataException();
    }
    static string Resolve(FileRequest request, string root) {
        if(!Regex.IsMatch(root,@"^[a-zA-Z]:\\") || root.Length<=3 ||
           !String.Equals(Path.GetFullPath(root),root,StringComparison.OrdinalIgnoreCase) ||
           request.root!=Path.GetFileName(root) || request.parts==null ||
           request.parts.Length<1 || request.parts.Length>64 ||
           !Regex.IsMatch(request.hash ?? "",@"\A[0-9a-f]{64}\z"))throw new InvalidDataException();
        for(DirectoryInfo dir=new DirectoryInfo(root);dir!=null;dir=dir.Parent)SafePath(dir.FullName);
        string path=root;
        foreach(string part in request.parts){
            if(String.IsNullOrEmpty(part) || part.Length>255 || part.TrimEnd(' ','.')!=part ||
               part.IndexOfAny(Path.GetInvalidFileNameChars())>=0 || Device.IsMatch(part))
                throw new InvalidDataException();
            path=Path.GetFullPath(Path.Combine(path,part));
            if(!path.StartsWith(root+"\\",StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
            SafePath(path);
        }
        return path;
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
    static string Run(string[] args) {
        string[] binding=File.ReadAllLines(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"binding.txt"),Encoding.UTF8);
        if(binding.Length!=2 || args.Length==0 || args[0]!="chrome-extension://"+binding[0]+"/")
            return "This extension is not registered with CourseDrop.";
        FileRequest request;
        using(var input=new BinaryReader(Console.OpenStandardInput())){
            int length=input.ReadInt32();
            if(length<2 || length>32768)throw new InvalidDataException();
            byte[] raw=input.ReadBytes(length);
            if(raw.Length!=length)throw new InvalidDataException();
            using(var data=new MemoryStream(raw))
                request=(FileRequest)new DataContractJsonSerializer(typeof(FileRequest)).ReadObject(data);
        }
        if(request==null || (request.action!="open" && request.action!="show"))throw new InvalidDataException();
        if(request.root!=Path.GetFileName(binding[1]))return "The Windows helper is linked to a different course folder.";
        string path=Resolve(request,binding[1]);
        string ext=Path.GetExtension(path).TrimStart('.').ToLowerInvariant();
        if(!Regex.IsMatch(ext,@"\A[a-z0-9]{1,12}\z"))throw new InvalidDataException();
        string token=" "+ext+" ";
        if(!Docs.Contains(token) && !Text.Contains(token))
            return "CourseDrop cannot open this file type. Use Copy path to locate it.";
        using(var file=new FileStream(path,FileMode.Open,FileAccess.Read,FileShare.Read)){
            if(file.Length>200L*1024*1024 || file.Length==0)throw new InvalidDataException();
            using(var sha=SHA256.Create()){
                string fingerprint=BitConverter.ToString(sha.ComputeHash(file)).Replace("-","").ToLowerInvariant();
                if(request.hash!=fingerprint)return "This file changed. Refresh the folder and try again.";
            }
        }
        if(request.action=="show"){
            Reveal(path);
        }else if(Text.Contains(token)){
            // Display source files as text even if a scripting runtime is installed.
            Process.Start(new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"notepad.exe"),"\""+path+"\"") {
                WorkingDirectory=Environment.SystemDirectory,UseShellExecute=false
            });
        }else{
            Process.Start(new ProcessStartInfo(path) {
                WorkingDirectory=Environment.SystemDirectory,UseShellExecute=true,Verb="open"
            });
        }
        return null;
    }
    [STAThread]
    static void Main(string[] args){
        string error;
        try{error=Run(args);}
        catch(InvalidDataException){error="The helper could not verify this file in the registered sync folder.";}
        catch(IOException){error="File unavailable. Refresh the folder and try again.";}
        catch(UnauthorizedAccessException){error="Windows denied access to this file.";}
        catch(System.ComponentModel.Win32Exception){error="Windows could not open this file. Use Folder to select it in Explorer.";}
        catch(Exception){error="Could not open this file. Check the CourseDrop Windows helper setup.";}
        // These are fixed messages. No path or other external text is echoed.
        var json=error==null?"{\"ok\":true}":"{\"ok\":false,\"error\":\""+error+"\"}";
        var response=Encoding.UTF8.GetBytes(json);
        using(var output=new BinaryWriter(Console.OpenStandardOutput())){
            output.Write(response.Length);
            output.Write(response);
        }
    }
}
