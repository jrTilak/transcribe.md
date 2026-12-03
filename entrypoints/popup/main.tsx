import { createRoot } from "react-dom/client";
import { Exporter } from "../../components/Exporter";
import { ExportProgress } from "../../components/ExportProgress";
import "./style.css";
const job = new URLSearchParams(location.search).get("job");
createRoot(document.getElementById("root")!).render(
  <main>
    <header>
      <span aria-hidden="true">≋</span>
      <h1>
        transcribe<span>.md</span>
      </h1>
    </header>
    {job ? <ExportProgress id={job} /> : <Exporter />}
  </main>,
);
