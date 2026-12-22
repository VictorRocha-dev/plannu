// npm run tenancy:adopt: the owner (OWNER_EMAIL) adopts the database the app used before accounts, as it is.
// Nothing in that database is read, copied or changed: only the control database gets his user row ('comp' subscription).
// Safe to run again. Reads .env.local when it exists; CONTROL_DATABASE_URL picks the control database (data/control.db).
import { controlTarget, openControl } from "../src/server/control/connect";
import { adoptOwner } from "../src/server/tenancy/accounts";
import { isRemoteRef, legacyRef, ownerEmail } from "../src/server/tenancy/refs";

const email = ownerEmail();
if (!email) {
  console.error("Defina OWNER_EMAIL (o e-mail do dono) e rode de novo.");
  process.exit(1);
}
const ref = legacyRef();
const target = controlTarget();
const control = await openControl(target);
try {
  const { user, created } = await adoptOwner(control, { email, ref, authToken: isRemoteRef(ref) ? process.env.TURSO_AUTH_TOKEN : null });
  console.log(`${created ? "Dono cadastrado" : "Dono já estava cadastrado"}: ${user.email} (${user.id})`);
  console.log(`Banco de dados: ${user.db_ref}`);
  console.log(`Controle: ${target.file ?? target.url.replace(/\?.*$/, "")}`);
} finally {
  control.close();
}
