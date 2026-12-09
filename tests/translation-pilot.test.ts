import test from "node:test";
import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import {loadConfig} from "../src/config.js";
import {pilotAllowsGemini} from "../src/translation-pilot.js";
import {processPending} from "../src/processor.js";
import type {TranslationProvider} from "../src/translation.js";

const groupId = "c"+"a".repeat(24);
const connectionId = "c"+"b".repeat(24);
const start = new Date("2026-01-01T00:00:00Z");
const claimed = new Date(start.getTime()-1000);
const group = {tenantId:"tenant-a",connectionId,claimedAt:claimed,consentAt:claimed,
  gateway:"WEB",enabled:true,whatsappGroupId:"1234567890@g.us",targetLanguages:["en","si"]};
const env = {DATABASE_URL:"mysql://u:p@localhost/wbot",ADMIN_API_KEY:"a".repeat(64),
  WHATSAPP_VERIFY_TOKEN:"b".repeat(32),PORTAL_PROXY_TOKEN:"p".repeat(32),
  PORTAL_PUBLIC_URL:"https://example.com/portal/",GEMINI_API_KEY:"fixture",TRANSLATION_PROVIDER:"gemini",
  GEMINI_PILOT_GROUP_ID:groupId,GEMINI_PILOT_CONNECTION_ID:connectionId,
  GEMINI_PILOT_NOT_BEFORE:start.toISOString(),DRY_RUN:"true"};
const cfg = loadConfig(env);
const candidate = {groupId,createdAt:new Date(start.getTime()+1000),group};
const connection={active:true,status:"CONNECTED",kind:"BUSINESS",tenantId:"tenant-a"};
const policy={customerNumbersEnabled:true,businessEnabled:true,personalEnabled:true};
function database(liveGroup=group,liveConnection=connection) {
 return {group:{findUnique:async()=>liveGroup},customerWhatsAppConnection:{findUnique:async()=>liveConnection},
   whatsAppConnectionPolicy:{findUnique:async()=>policy},tenantSubscription:{findUnique:async()=>({translationEnabled:true})}};
}
test("cloud Gemini fails closed without complete pilot scope and dry run",()=>{
 assert.throws(()=>loadConfig({...env,GEMINI_PILOT_GROUP_ID:undefined}));
 assert.throws(()=>loadConfig({...env,GEMINI_PILOT_GROUP_ID:undefined,GEMINI_PILOT_CONNECTION_ID:undefined,GEMINI_PILOT_NOT_BEFORE:undefined}));
 assert.throws(()=>loadConfig({...env,DRY_RUN:"false"}));
 assert.throws(()=>loadConfig({...env,GEMINI_PILOT_NOT_BEFORE:"yesterday"}));
 assert.equal(loadConfig({...env,PORTAL_PROXY_TOKEN:undefined,GEMINI_PILOT_GROUP_ID:undefined,GEMINI_PILOT_CONNECTION_ID:undefined,GEMINI_PILOT_NOT_BEFORE:undefined}).TRANSLATION_PROVIDER,"gemini");
});
test("only fresh approved group with unchanged consent and connection may use Gemini",async()=>{
 const db=database() as unknown as PrismaClient;
 assert.equal(await pilotAllowsGemini(db,cfg,candidate),true);
 assert.equal(await pilotAllowsGemini(db,cfg,{...candidate,groupId:"other"}),false);
 assert.equal(await pilotAllowsGemini(db,cfg,{...candidate,createdAt:claimed}),false);
 assert.equal(await pilotAllowsGemini(db,cfg,{...candidate,group:{...group,consentAt:null}}),false);
 assert.equal(await pilotAllowsGemini(database({...group,tenantId:"other"}) as unknown as PrismaClient,cfg,candidate),false);
 assert.equal(await pilotAllowsGemini(database(group,{...connection,active:false}) as unknown as PrismaClient,cfg,candidate),false);
});
test("worker sends only approved new message to Gemini and keeps other jobs mock and dry-run",async()=>{
 const writes:Array<Record<string,unknown>>=[];
 const record={...candidate,id:"approved",attempts:0,sourceLanguage:null,outputText:null,originalText:"Hello",
   senderId:"fixture",externalMessageId:"fixture"};
 const db={...database(),languageCatalog:{findMany:async()=>[{code:"en",name:"English"},{code:"si",name:"Sinhala"}]},
  message:{updateMany:async()=>({count:1}),findMany:async()=>[
    record,{...record,id:"old",createdAt:claimed},{...record,id:"outside",groupId:"other"}
  ],update:async({data}:{data:Record<string,unknown>})=>{writes.push(data);return data;}}} as unknown as PrismaClient;
 let calls=0;
 const provider:TranslationProvider={async detect(){throw Error("unexpected");},async translate(){throw Error("unexpected");},
  async translateBatch(){calls++;return {sourceLanguage:"en",translations:{en:"Hello",si:"Synthetic translation"}};}};
 assert.equal(await processPending(db,provider,cfg),3);
 assert.equal(calls,1);
 const outputs=writes.filter(x=>typeof x.outputText==="string").map(x=>String(x.outputText));
 assert.equal(outputs.filter(x=>x.includes("[MOCK")).length,2);
 assert.equal(outputs.filter(x=>x.includes("Synthetic translation")).length,1);
 assert.equal(writes.filter(x=>x.status==="COMPLETED"&&x.outboundMessageId===null).length,3);
});
