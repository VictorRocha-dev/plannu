// Care of the local database: npm run db:check | db:backup | db:restore -- [backup file]
import { basename, resolve } from "node:path";
import { backupDatabase, checkDatabase, listBackups, restoreDatabase } from "../src/server/backup";
import { localFile } from "../src/server/sql";

const [command, arg] = process.argv.slice(2);
const file = localFile();
if (!file) throw new Error("Estes comandos cuidam do banco local. O Turso tem os próprios backups.");

if (command === "check") {
  console.log(`Banco íntegro: ${checkDatabase(file)} lançamentos, ${listBackups(file).length} backup(s).`);
} else if (command === "backup") {
  checkDatabase(file);
  console.log("Backup conferido:", backupDatabase(file));
} else if (command === "restore") {
  if (arg) {
    const { previous, transactions } = restoreDatabase(resolve(arg), file);
    console.log(`Restaurado: ${transactions} lançamentos. O banco anterior ficou em ${previous}`);
  } else {
    console.log("Pare o app e informe o backup: npm run db:restore -- <arquivo>");
    for (const backup of listBackups(file)) console.log(" ", basename(backup), "→", backup);
  }
} else {
  console.error("Use: check, backup ou restore");
  process.exit(1);
}
