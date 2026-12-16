import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <>
      <h1>Page not found</h1>
      <p>
        This address does not lead anywhere. <Link to="/">Go to today’s readings</Link>
      </p>
    </>
  );
}
