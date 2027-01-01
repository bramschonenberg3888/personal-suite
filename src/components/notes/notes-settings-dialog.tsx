'use client';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LabelsSettings } from '@/components/workspace/labels-settings';
import { ProjectsSettings } from '@/components/workspace/projects-settings';

export function NotesSettingsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Projects and labels</DialogTitle>
          <DialogDescription>
            Projects sit under a client (or are personal); labels can be put on any note or task.
          </DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="projects">
          <TabsList variant="line">
            <TabsTrigger value="projects">Projects</TabsTrigger>
            <TabsTrigger value="labels">Labels</TabsTrigger>
          </TabsList>
          <TabsContent value="projects" className="mt-4">
            <ProjectsSettings />
          </TabsContent>
          <TabsContent value="labels" className="mt-4">
            <LabelsSettings />
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
