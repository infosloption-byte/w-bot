// Explicit allowlists prevent either child from inheriting the other gateway's credentials.
const sharedKeys=["WEB_GATEWAY_TOKEN","WEB_PAIRING_PHONE_NUMBER","WEB_ACTIVATION_DEBUG","WEB_CONNECT_ENABLED","WEB_DRY_RUN","WEB_VERSION_SOURCE","API_INGRESS_URL"];
const byonKeys=["BYON_GATEWAY_TOKEN","BYON_VAULT_MASTER_KEY","BYON_PILOT_CONNECTION_IDS","BYON_CONNECT_ENABLED","BYON_DRY_RUN","BYON_VERSION_SOURCE","BYON_MAX_SESSIONS","BYON_API_ORIGIN"];
function pick(env, keys) {
  return Object.fromEntries(keys.filter(k=>env[k]!==undefined).map(k=>[k,env[k]]));
}
export function childEnvironments(env=process.env) {
  const enabled=env.COMBINED_BYON_ENABLED ?? "false";
  if (!["true","false"].includes(enabled)) throw Error("Invalid COMBINED_BYON_ENABLED");
  const common={PATH:"/usr/local/bin:/usr/bin:/bin",NODE_ENV:"production",HOME:"/tmp"};
  return {
    enabled:enabled==="true",
    shared:{...common,...pick(env,sharedKeys),PORT:"9029",WEB_AUTH_DIR:"/data/auth",WEB_BIND_HOST:"::"},
    byon:{...common,...pick(env,byonKeys),PORT:"9039",BYON_PORT:"9039",BYON_CLOUD_MODE:"true",
      BYON_COMBINED_MODE:"true",BYON_AUTH_MODE:"railway",BYON_AUTH_DIR:"/data/auth",
      BYON_VAULT_DIR:"/data/auth/.byon-vault",BYON_BIND_HOST:"::",
      BYON_CONNECT_ENABLED:env.BYON_CONNECT_ENABLED??"false",BYON_DRY_RUN:env.BYON_DRY_RUN??"true",
      BYON_MAX_SESSIONS:env.BYON_MAX_SESSIONS??"2",BYON_VERSION_SOURCE:env.BYON_VERSION_SOURCE??"live"}
  };
}
