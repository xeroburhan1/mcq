// Demo data: ~30 IT questions, 24 students, exams in every state. Usage: npm run seed:demo   (uses DATABASE_URL if set, else .data/db.json)
import { getDb } from '../server/db.js';
import { parseQuestions } from '../server/parse.js';
import { hashPassword } from '../server/auth.js';
import { uid, nowIso, slugify } from '../server/util.js';
import { normalizeExamInput, saveQuestions, grade, getQuestions } from '../server/exams.js';

const BANK = `
# ICT
1. Which layer of the OSI model is responsible for routing?
A. Data Link
B. Network
C. Transport
D. Session
Answer: B
2. Which protocol is used to translate a domain name into an IP address?
A. DHCP
B. FTP
C. DNS
D. SMTP
Answer: C
3. What is the default port of HTTPS?
A. 80
B. 8080
C. 21
D. 443
Answer: D
4. Which data structure uses the LIFO principle?
A. Queue
B. Stack
C. Array
D. Tree
Answer: B
5. In SQL, which command removes all rows from a table without logging individual row deletions?
A. DELETE
B. DROP
C. TRUNCATE
D. REMOVE
Answer: C
6. Which of the following is NOT an operating system?
A. Linux
B. Android
C. Oracle
D. Windows
Answer: C
7. The binary equivalent of decimal 10 is
A. 1010
B. 1100
C. 1001
D. 0110
Answer: A
8. Which device connects different networks and forwards packets between them?
A. Hub
B. Switch
C. Router
D. Repeater
Answer: C
9. What does ACID stand for in databases?
A. Atomicity, Consistency, Isolation, Durability
B. Accuracy, Consistency, Integrity, Data
C. Atomicity, Control, Isolation, Data
D. Availability, Consistency, Integrity, Durability
Answer: A
10. Which sorting algorithm has the best average-case time complexity among these?
A. Bubble sort
B. Insertion sort
C. Merge sort
D. Selection sort
Answer: C
11. IPv6 addresses are how many bits long?
A. 32
B. 64
C. 128
D. 256
Answer: C
12. Which of these is a primary key characteristic?
A. It can contain duplicates
B. It can be NULL
C. It uniquely identifies each row
D. It must be a string
Answer: C
13. Which attack floods a server with traffic from many sources?
A. Phishing
B. DDoS
C. SQL injection
D. Spoofing
Answer: B
14. Which HTTP method is idempotent and used to retrieve data?
A. POST
B. GET
C. PATCH
D. CONNECT
Answer: B
15. What is the full form of RAM?
A. Read Access Memory
B. Random Access Memory
C. Rapid Application Memory
D. Run Active Memory
Answer: B
16. Which layer of TCP/IP handles end-to-end reliable delivery?
A. Application
B. Internet
C. Transport
D. Link
Answer: C
17. A relational database table is also called a
A. Relation
B. Tuple
C. Attribute
D. Schema
Answer: A
18. Which cryptographic algorithm is asymmetric?
A. AES
B. DES
C. RSA
D. RC4
Answer: C
19. The time complexity of binary search is
A. O(n)
B. O(log n)
C. O(n log n)
D. O(1)
Answer: B
20. Which language is primarily used to style web pages?
A. HTML
B. CSS
C. SQL
D. XML
Answer: B
# Math
21. What is 15% of 200?
A. 20
B. 25
C. 30
D. 35
Answer: C
22. If x + 5 = 12, then x equals
A. 5
B. 6
C. 7
D. 8
Answer: C
23. The average of 10, 20 and 30 is
A. 15
B. 20
C. 25
D. 30
Answer: B
24. The square root of 144 is
A. 11
B. 12
C. 13
D. 14
Answer: B
25. A train covers 120 km in 2 hours. Its speed is
A. 50 km/h
B. 60 km/h
C. 70 km/h
D. 80 km/h
Answer: B
`;

const db = await getDb();
const items = parseQuestions(BANK).map((q, i) => ({ ...q, explanation: i % 3 === 0 ? 'A standard fact from the ICT syllabus.' : '' }));
console.log(`parsed ${items.length} questions`);

const H = 3600e3;
const now = Date.now();
const defs = [
  { title: 'Mock Test-01', program: 'Bangladesh Bank AD ICT Special Batch', startAt: now - 52 * H, endAt: now - 50 * H, durationMin: 60, take: 0.85 },
  { title: 'Mock Test-02', program: 'Bangladesh Bank AD ICT Special Batch', startAt: now - 5 * H, endAt: now - 1 * H, durationMin: 60, take: 0.7, resultMode: 'manual' },
  { title: 'Mock Test-03', program: 'Bangladesh Bank AD ICT Special Batch', startAt: now - 1 * H, endAt: now + 5 * H, durationMin: 60, take: 0 },
  { title: 'Mock Test-04', program: 'Bangladesh Bank AD ICT Special Batch', startAt: now + 28 * H, endAt: now + 30 * H, durationMin: 60, take: 0 },
];
const students = [];
const names = ['Rahim Uddin', 'Karim Hasan', 'Nusrat Jahan', 'Tanvir Ahmed', 'Sadia Islam', 'Mehedi Hasan', 'Farhana Akter', 'Imran Hossain', 'Jannatul Ferdous', 'Shakil Mia', 'Tasnim Rahman', 'Arif Chowdhury', 'Mitu Khatun', 'Rakib Hasan', 'Sumaiya Binte', 'Nahid Sarker', 'Lamia Sultana', 'Zahid Hasan', 'Rumana Parvin', 'Fahim Shahriar', 'Ayesha Siddika', 'Mahmudul Haque', 'Sabrina Yeasmin', 'Habib Rahman'];
const batches = ['Batch 9', 'Batch 10', 'Bangladesh Bank AD ICT Special Batch'];
const hash = await hashPassword('student123');
for (let i = 0; i < names.length; i++) {
  const email = `student${i + 1}@example.com`;
  const id = uid();
  if (!(await db.insert('idents', 'e:' + email, { uid: id }))) { const r = await db.get('idents', 'e:' + email); students.push(await db.get('users', r.uid)); continue; }
  const u = { id, name: names[i], email, phone: `01${7 + (i % 3)}0000${String(1000 + i)}`, role: 'student', batch: batches[i % 3], passHash: hash, status: 'active', tokenVersion: 1, failed: 0, lockedUntil: null, createdAt: nowIso(), lastLoginAt: null };
  await db.put('users', id, u); await db.put('idents', 'p:' + u.phone, { uid: id });
  students.push(u);
}
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

for (const d of defs) {
  const input = normalizeExamInput({ ...d, startAt: new Date(d.startAt).toISOString(), endAt: new Date(d.endAt).toISOString(), instructions: [], shuffleQuestions: true, resultMode: d.resultMode || 'at_end' });
  const id = uid();
  let exam = { id, slug: slugify(d.title), ...input, status: 'published', questionCount: 0, sections: [], releasedAt: null, createdAt: nowIso(), updatedAt: nowIso() };
  await db.put('exams', id, exam);
  ({ exam } = await saveQuestions(db, exam, items));
  const qs = await getQuestions(db, id);
  if (d.take > 0) {
    for (const s of students) {
      if (rnd() > d.take) continue;
      const skill = 0.35 + rnd() * 0.6;
      const answers = {};
      for (const q of qs) { const r = rnd(); if (r < 0.1) continue; answers[q.id] = rnd() < skill ? q.answer : (q.answer + 1 + Math.floor(rnd() * (q.options.length - 1))) % q.options.length; }
      const g = grade(exam, qs, answers);
      const startedAt = new Date(d.startAt + rnd() * H / 2);
      const taken = Math.round((20 + rnd() * 38) * 60);
      const a = {
        id: `${id}:${s.id}`, examId: id, userId: s.id, name: s.name, email: s.email, phone: s.phone, batch: s.batch, status: 'submitted',
        startedAt: startedAt.toISOString(), deadlineAt: new Date(+startedAt + 3600e3).toISOString(), submittedAt: new Date(+startedAt + taken * 1000).toISOString(),
        autoSubmitted: false, answers, marked: [], tabSwitches: 0, seed: uid(), total: qs.length,
        score: g.score, correct: g.correct, wrong: g.wrong, skipped: g.skipped, negative: g.negative, sections: g.sections, timeTakenSec: taken, gradedAt: nowIso(),
      };
      await db.put('attempts', a.id, a, { parent: id });
    }
  }
  console.log(`exam "${d.title}" → /e/${exam.slug}`);
}
console.log('\nStudent login: student1@example.com / student123\nAdmin login: admin@example.com / admin12345 (dev default)');
await db.close?.();
process.exit(0);
