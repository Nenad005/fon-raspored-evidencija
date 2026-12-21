import { get, run, transaction } from "../lib/db.ts";
import { newActivation } from "../lib/credentials.ts";

const [username, ...extra] = process.argv.slice(2);
if (!username || extra.length || username.startsWith("--")) {
  throw new Error("Upotreba: npm run db:reactivate -- KORISNICKO_IME");
}
const user = get<{ id: number; username: string }>(
  "SELECT id, username FROM users WHERE username = ?",
  username.trim(),
);
if (!user)
  throw new Error("Nalog nije pronađen. Nijedan nalog nije promenjen.");
const activation = newActivation();
transaction(() => {
  run(
    "UPDATE users SET credential = ?, activated = 0 WHERE id = ?",
    activation.hash,
    user.id,
  );
  run("DELETE FROM auth_sessions WHERE user_id = ?", user.id);
});
console.log(`${user.username}: ${activation.code}`);
console.log(
  "Samo ovaj nalog sada zahteva aktivaciju. Na stranici Prvi pristup postavi novu lozinku.",
);
