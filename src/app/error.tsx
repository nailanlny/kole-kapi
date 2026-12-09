'use client';

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <section className="empty" role="alert"><h1>This page could not load</h1>
    <p>Please try again. If it keeps happening, contact your workspace Admin.</p><button onClick={reset}>Try again</button></section>;
}
