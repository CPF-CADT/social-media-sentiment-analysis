import { NotFoundState } from '../components/StateBlocks';

export function NotFoundPage() {
  return (
    <NotFoundState
      title="Page not found (404)"
      message="The route you entered does not exist in Creator Insights."
      backTo="/"
      backLabel="Return to Overview"
    />
  );
}
