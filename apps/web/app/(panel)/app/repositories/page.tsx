import { redirect } from 'next/navigation';

/** GitHub still returns here after its own setup screens. */
export default function RepositoriesPage() {
  redirect('/app/projects');
}
