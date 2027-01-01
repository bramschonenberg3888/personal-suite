import { ProjectHub } from '@/components/workspace/hub-page';

export const metadata = {
  title: 'Project | Personal Suite',
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjectHub id={id} />;
}
