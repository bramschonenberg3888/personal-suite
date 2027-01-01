import { TasksPage } from '@/components/tasks/tasks-page';

export const metadata = {
  title: 'Tasks | Personal Suite',
  description: 'Tasks due today and coming up',
};

export default function Page() {
  return <TasksPage />;
}
