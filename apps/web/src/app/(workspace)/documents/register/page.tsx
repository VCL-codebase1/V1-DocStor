import { redirect } from 'next/navigation';

export default function RegisterDocumentRedirectPage() {
  redirect('/documents/new');
}
