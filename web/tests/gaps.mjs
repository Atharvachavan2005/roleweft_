import assert from "node:assert/strict";
import { skillGaps } from "../lib/gaps.ts";

const job = (company, ...skills) => ({ company, skills });
const rows = [
  job("A", "Python", "SQL"), job("A", "Python", "SQL"),
  job("B", "Python", "AWS"), job("C", "Python", "AWS"),
  job("D", "Python"), job("E"), job("F", "Vue"), job("G", "Python", "SQL", "AWS")
];
const gaps = skillGaps(rows, ["python"]);
assert.deepEqual(gaps.complete, [rows[4]]);
assert.deepEqual(gaps.ranked.map(g => [g.skill, g.roles.length, g.employers]), [["AWS",2,2],["SQL",2,1]]);
assert.deepEqual(skillGaps(rows, []).ranked, []);
assert.deepEqual(skillGaps(rows.slice(0,2), ["Python", "SQL"]).complete, rows.slice(0,2));
console.log("Skill gap checks passed");
