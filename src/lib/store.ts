import { createStore, del, entries, get, set } from 'idb-keyval';
import type { Attempt, Exam, ExamFiles } from './types.ts';

const exams = createStore('real-exam-de', 'kv');
const files = createStore('real-exam-file', 'kv');
const attempts = createStore('real-exam-bai', 'kv');

export const uid = () => crypto.getRandomValues(new Uint32Array(2)).reduce((s, n) => s + n.toString(36), '');

export const listExams = async () => (await entries<string, Exam>(exams)).map(e => e[1]).sort((a, b) => b.createdAt - a.createdAt);
export const getExam = (id: string) => get<Exam>(id, exams);
export const saveExam = (e: Exam) => set(e.id, e, exams);
export const getFiles = (id: string) => get<ExamFiles>(id, files);
export const saveFiles = (id: string, f: ExamFiles) => set(id, f, files);
export const getAudio = (id: string) => get<Blob[]>(`${id}:nghe`, files);
export const saveAudio = (id: string, list: Blob[]) => set(`${id}:nghe`, list, files);

export const listAttempts = async () => (await entries<string, Attempt>(attempts)).map(e => e[1]).sort((a, b) => b.startedAt - a.startedAt);
export const getAttempt = (id: string) => get<Attempt>(id, attempts);
export const saveAttempt = (a: Attempt) => set(a.id, a, attempts);

export async function removeExam(id: string) {
  await del(id, exams);
  await del(id, files);
  await del(`${id}:nghe`, files);
  for (const a of await listAttempts()) if (a.examId === id) await del(a.id, attempts);
}
