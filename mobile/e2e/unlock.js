// The Games Master lets the team past this mini-game.
const r = http.get(`http://localhost:3000/e2e/unlock?stop=${STOP}`);
if (!r.ok) throw new Error(r.body);
