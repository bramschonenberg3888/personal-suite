import { PageHeader } from '@/components/layout/page-header';
import { DrawingList } from '@/components/drawing/drawing-list';

export default function DrawingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Drawings" description="Create and manage your Excalidraw drawings" />

      <DrawingList />
    </div>
  );
}
