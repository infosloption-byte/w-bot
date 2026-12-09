import { spawn } from "node:child_process";
import { childEnvironments } from "./environment.mjs";

const config=childEnvironments();
const children=new Map();
let stopping=false;
let exitCode=0;
let forceTimer;
function finish() {
  if (!children.size && stopping) {
    clearTimeout(forceTimer);
    process.exit(exitCode);
  }
}
function shutdown(code=0) {
  if (stopping) return;
  stopping=true; exitCode=code;
  for (const child of children.values()) child.kill("SIGTERM");
  forceTimer=setTimeout(()=>{
    for(const child of children.values()) child.kill("SIGKILL");
  },8000);
  forceTimer.unref();
  finish();
}
function launch(name, user, dir, env) {
  const child=spawn("/usr/sbin/gosu",[user,"/usr/local/bin/node","index.mjs"],
    {cwd:dir,env,stdio:["ignore","inherit","inherit"]});
  children.set(name,child);
  let handled=false;
  function ended(code) {
    if(handled)return;
    handled=true;
    children.delete(name);
    if(!stopping) {
      if(name==="shared"){
        console.error("Shared gateway exited; shutting down combined service");
        shutdown(code||1);
      }else{
        console.error("BYON gateway exited; shared gateway remains running");
      }
    }
    finish();
  }
  child.once("error",()=>ended(1));
  child.once("exit",code=>ended(code));
}
process.on("SIGTERM",()=>shutdown());
process.on("SIGINT",()=>shutdown());
launch("shared","node","/app/web",config.shared);
if(config.enabled) launch("byon","byon","/app/byon",config.byon);
else console.info("Combined gateway: BYON process disabled");
