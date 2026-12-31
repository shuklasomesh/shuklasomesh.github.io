#!/bin/sh
# Builds the browser on Windows with the compiler that Windows brings along. $1 = the unpacked Microsoft.Web.WebView2 package.
# The result lies in app/ and is packed into aicoworkerr-browser.zip by build.mjs.
set -e; cd "$(dirname "$0")"; W="$1"; mkdir -p app
cp "$W/lib/net462/Microsoft.Web.WebView2.Core.dll" "$W/lib/net462/Microsoft.Web.WebView2.WinForms.dll" "$W/build/native/x64/WebView2Loader.dll" app/; cp "$W/LICENSE.txt" app/WebView2-LICENSE.txt
MSYS_NO_PATHCONV=1 /c/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe /nologo /target:winexe /platform:x64 /optimize+ /win32icon:icon.ico /out:app/aicoworkerr.exe /resource:page.js,page.js /resource:bar.html,bar.html /r:app/Microsoft.Web.WebView2.Core.dll /r:app/Microsoft.Web.WebView2.WinForms.dll /r:System.Web.Extensions.dll /r:System.Windows.Forms.dll /r:System.Drawing.dll Browser.cs
rm -f app/*.pdb
