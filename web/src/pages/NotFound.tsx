import { Link } from "react-router-dom";
import Page from "../ui/Page";

export default function NotFound() {
  return (
    <Page title="Nothing here" eyebrow="404">
      <p className="sec mt-3">That page is not part of the log.</p>
      <Link to="/" className="link mt-4 inline-block self-start py-2.5">
        Back to Spotter
      </Link>
    </Page>
  );
}
