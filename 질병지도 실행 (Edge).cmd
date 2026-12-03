@echo off
rem Disease map - opens the app in a Microsoft Edge app window
set "PAGE=%~dp0app\index.html"
set "PAGE=%PAGE:\=/%"
start "" msedge --app="file:///%PAGE%" --window-size=1440,920
