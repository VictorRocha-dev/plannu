import { createDb, migrate } from "../src/server/sql";

const db = createDb();
await migrate(db);
console.log("Banco atualizado.");
