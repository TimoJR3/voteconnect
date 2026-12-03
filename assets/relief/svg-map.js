let drawing;

async function loadDrawing() {
  const response = await fetch(new URL("fallback.svg", import.meta.url));
  if (!response.ok) throw new Error(`Map drawing: HTTP ${response.status}`);
  const template = document.createElement("template");
  template.innerHTML = await response.text();
  return template.content.firstElementChild;
}

export async function svgMap(host, { projects, onPick } = {}) {
  drawing ??= loadDrawing();
  const source = await drawing.catch(error => { drawing = null; throw error; });
  const svg = source.cloneNode(true);
  const markers = Array.from(svg.querySelectorAll(".fb-pin"));
  const byId = new Map(projects?.map(project => [project.id, project]));
  for (const pin of markers) {
    const project = byId.get(pin.dataset.id);
    if (!onPick || !project) continue;
    pin.setAttribute("role", "button");
    pin.setAttribute("tabindex", "0");
    pin.setAttribute("aria-label", project.title);
    pin.addEventListener("click", () => onPick(project.id, pin));
    pin.addEventListener("keydown", event => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      onPick(project.id, pin);
    });
  }
  host.append(svg);
  return {
    setSelected(ids) {
      for (const pin of markers) {
        const selected = ids.includes(pin.dataset.id);
        pin.classList.toggle("is-sel", selected);
        if (pin.getAttribute("role") === "button") pin.setAttribute("aria-pressed", String(selected));
      }
    }
  };
}
