import Link from 'next/link';

export default function NotFound() {
  return <section className="empty"><h1>Not available</h1>
    <p>This page does not exist, or you do not have access to it.</p><Link href="/projects">Back to projects</Link></section>;
}
