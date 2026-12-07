import { NotesRoute } from '@/features/notes/notes-screen';

/**
 * «Учить» (кнопка в шторке произведения): режим ожидания на экране нот — курсор ждёт нужные ноты с пианино,
 * подсветка верных и неверных, переход к такту (docs/PRACTICE_WAIT_PLAN.md, docs/DESIGN.md §14).
 */
export function PracticeScreen() {
  return <NotesRoute practice />;
}
