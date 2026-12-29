using System;
using System.CodeDom.Compiler;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.CSharp;
using Microsoft.Win32;

// Per-user setup. A separate host and registry entry leave Chrome unchanged.
internal static class Setup {
    const string Host="org.coursedrop.firefox";
    const string Extension="coursedrop-cfbab2aeaa98475980e0e2c36204d85e@coursedrop.local";
    const string Key=@"Software\Mozilla\NativeMessagingHosts\"+Host;
    static readonly string Home=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CourseDrop","Firefox");
    static readonly Encoding Utf8=new UTF8Encoding(false);
    static void Ordinary(string path){
        if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)
            throw new IOException("Choose a local folder without links or junctions.");
    }
    static string Folder(){
        using(var picker=new FolderBrowserDialog()){
            picker.Description="Select a dedicated folder such as NUST LMS. CourseDrop will be able to check all files in this folder.";
            picker.ShowNewFolderButton=true;
            var candidate=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),"Downloads","NUST LMS");
            if(Directory.Exists(candidate))picker.SelectedPath=candidate;
            return picker.ShowDialog()==DialogResult.OK ? picker.SelectedPath : null;
        }
    }
    internal static string Build(string dir,string folder,string source){
        var root=new DirectoryInfo(folder);
        if(!root.Exists || root.Parent==null || root.FullName.StartsWith(@"\\") ||
           String.Equals(root.FullName,Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),StringComparison.OrdinalIgnoreCase))
            throw new IOException("Choose a dedicated local folder for your courses.");
        for(var check=root;check!=null;check=check.Parent)Ordinary(check.FullName);
        Directory.CreateDirectory(dir);
        Ordinary(Path.GetDirectoryName(dir));Ordinary(dir);
        var exe=Path.Combine(dir,"FirefoxFiles.exe");
        var binding=Path.Combine(dir,"binding.txt");
        var manifest=Path.Combine(dir,"host.json");
        foreach(string p in new[]{exe,binding,manifest})if(File.Exists(p))Ordinary(p);
        string token=Guid.NewGuid().ToString("N");
        if(File.Exists(binding)){
            string[] prior=File.ReadAllLines(binding,Utf8);
            Guid parsed;
            if(prior.Length==2 && prior[1]==root.FullName && Guid.TryParseExact(prior[0],"N",out parsed))token=prior[0];
        }
        var options=new CompilerParameters(new[]{"System.dll","System.Core.dll","System.Web.Extensions.dll"},exe){
            GenerateExecutable=true,GenerateInMemory=false,IncludeDebugInformation=false,CompilerOptions="/target:winexe /optimize+"
        };
        using(var compiler=new CSharpCodeProvider()){
            var result=compiler.CompileAssemblyFromFile(options,source);
            if(result.Errors.HasErrors)throw new IOException("Could not compile the helper. Close any active sync and retry. "+result.Errors[0].ErrorText);
        }
        File.WriteAllLines(binding,new[]{token,root.FullName},Utf8);
        var settings=new {name=Host,description="CourseDrop course files for Firefox",type="stdio",path=exe,allowed_extensions=new[]{Extension}};
        File.WriteAllText(manifest,new JavaScriptSerializer().Serialize(settings),Utf8);
        return manifest;
    }
    static void Run(bool remove,string folder){
        var manifest=Path.Combine(Home,"host.json");
        bool registered=false;
        using(var existing=Registry.CurrentUser.OpenSubKey(Key)){
            registered=existing!=null;
            if(registered && !String.Equals(existing.GetValue("") as string,manifest,StringComparison.OrdinalIgnoreCase))
                throw new IOException("A different helper is registered. No changes made.");
        }
        if(remove){
            if(registered)Registry.CurrentUser.DeleteSubKey(Key,false);
            if(Directory.Exists(Home)){
                Ordinary(Path.GetDirectoryName(Home));Ordinary(Home);
                foreach(var file in new[]{"binding.txt","FirefoxFiles.exe","host.json"}){
                    string path=Path.Combine(Home,file);
                    if(File.Exists(path)){Ordinary(path);File.Delete(path);}
                }
            }
            Console.WriteLine("Removed the Firefox helper. Course files and Chrome settings are unchanged.");
            return;
        }
        var selected=folder??Folder();
        if(String.IsNullOrEmpty(selected)){Console.WriteLine("Setup cancelled.");return;}
        Build(Home,selected,Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"FirefoxFiles.cs"));
        using(var key=Registry.CurrentUser.CreateSubKey(Key)){
            key.SetValue("",manifest,RegistryValueKind.String);
            if(!String.Equals(key.GetValue("") as string,manifest,StringComparison.OrdinalIgnoreCase))
                throw new IOException("Could not register the Firefox file helper.");
        }
        Console.WriteLine("Linked folder  "+selected);
        Console.WriteLine("In CourseDrop for Firefox, choose Connect linked folder and save settings.");
    }
    [STAThread] static int Main(string[] args){
        try{
            if(args.Length==0)Run(false,null);
            else if(args.Length==1 && args[0]=="remove")Run(true,null);
            else if(args.Length==2 && args[0]=="--folder" && Path.IsPathRooted(args[1]))Run(false,args[1]);
            else throw new ArgumentException("Expected a full local folder path after --folder.");
            return 0;
        }
        catch(Exception e){Console.Error.WriteLine(e.Message);return 1;}
    }
}
