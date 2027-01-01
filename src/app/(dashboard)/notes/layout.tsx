import { NotesLayout } from '@/components/notes/notes-layout';

export default function Layout({ children }: { children: React.ReactNode }) {
  return <NotesLayout>{children}</NotesLayout>;
}
