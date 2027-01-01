// Points the simulator's pretend camera at something.
const r = http.get(`http://localhost:3000/e2e/look?at=${AT}`);
if (!r.ok) throw new Error(r.body);
