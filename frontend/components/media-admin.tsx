import type { MediaAdminViewModel, RecordGalleryViewModel } from '@shared/portal-view-contracts';
import { GalleryEditor } from './gallery-editor';
import { MediaLibrary } from './media-library';

export function MediaAdmin({ data }: { data: MediaAdminViewModel }) {
  return <MediaLibrary initialKey={data.initialKey} targets={data.targets} initial={data.initial} />;
}

export function RecordGallery({ data }: { data: RecordGalleryViewModel }) {
  return (
    <GalleryEditor
      kind={data.kind}
      reference={data.reference}
      available={data.available}
      assigned={data.assigned}
      thumbnail={data.thumbnail}
      variants={data.variants}
    />
  );
}
