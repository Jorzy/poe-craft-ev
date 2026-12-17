// Checkbox dropdown on top of a <select multiple>: the select keeps the state (its id, options and selection),
// this draws a button and a list of checkboxes. Nothing ticked means "all". Changing a box fires "input" and
// "change" on the select, so code that listens to the select keeps working.
//   MultiSelect.enhance(select)  – once; again after the options changed, to redraw
//   MultiSelect.values(select)   – the ticked values
//   MultiSelect.set(select, [values])
(function () {
  const realValues = (sel) => [...sel.options].filter((o) => o.value !== "");

  function enhance(sel) {
    if (sel._ms) { sel._ms.refresh(); return sel._ms; }
    sel.multiple = true;
    sel.hidden = true;
    for (const o of [...sel.options]) if (o.value === "") o.remove(); // the old "All" option: nothing ticked is all now
    // a <label> around it would forward clicks on the checkboxes to the button – make it a plain field
    const parent = sel.parentElement;
    if (parent && parent.tagName === "LABEL") {
      const div = document.createElement("div");
      for (const a of parent.attributes) div.setAttribute(a.name, a.value);
      div.classList.add("field");
      while (parent.firstChild) div.appendChild(parent.firstChild);
      parent.replaceWith(div);
    }
    const wrap = document.createElement("div");
    wrap.className = "ms";
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ms-btn";
    btn.setAttribute("aria-haspopup", "true");
    const pop = document.createElement("div");
    pop.className = "ms-pop";
    pop.hidden = true;
    wrap.append(btn, pop);
    sel.after(wrap);

    const fire = () => { sel.dispatchEvent(new Event("input", { bubbles: true })); sel.dispatchEvent(new Event("change", { bubbles: true })); };
    function refresh() {
      const opts = realValues(sel);
      pop.replaceChildren();
      opts.forEach((o, i) => {
        const l = document.createElement("label");
        l.className = "ms-opt";
        const cb = document.createElement("input");
        cb.type = "checkbox";
        cb.dataset.i = String(i);
        cb.checked = o.selected;
        l.append(cb, document.createTextNode(" " + o.textContent));
        pop.appendChild(l);
      });
      const on = opts.filter((o) => o.selected);
      if (on.length) {
        const clear = document.createElement("button");
        clear.type = "button";
        clear.className = "ms-clear";
        clear.textContent = "Clear (show all)";
        pop.appendChild(clear);
      }
      btn.textContent = on.length === 0 ? "All" : on.length === 1 ? on[0].textContent : `${on.length} selected`;
      btn.title = on.length ? on.map((o) => o.textContent).join(", ") : "All – tick one or more to filter";
      btn.classList.toggle("on", on.length > 0);
    }
    // the boxes' own input events would reach the page's filter listeners before the select changed
    pop.addEventListener("input", (e) => e.stopPropagation());
    pop.addEventListener("change", (e) => {
      e.stopPropagation();
      const i = e.target.dataset.i;
      if (i == null) return;
      realValues(sel)[Number(i)].selected = e.target.checked;
      refresh();
      fire();
    });
    pop.addEventListener("click", (e) => {
      if (!e.target.classList.contains("ms-clear")) return;
      for (const o of sel.options) o.selected = false;
      refresh();
      fire();
    });
    btn.addEventListener("click", () => {
      const open = pop.hidden;
      document.querySelectorAll(".ms-pop").forEach((p) => { p.hidden = true; });
      pop.hidden = !open;
    });
    document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) pop.hidden = true; });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") pop.hidden = true; });

    sel._ms = {
      refresh,
      values: () => realValues(sel).filter((o) => o.selected).map((o) => o.value),
      set(v) {
        const s = new Set(Array.isArray(v) ? v : v ? [v] : []);
        for (const o of sel.options) o.selected = s.has(o.value);
        refresh();
      },
    };
    refresh();
    return sel._ms;
  }

  window.MultiSelect = {
    enhance,
    values: (sel) => (sel._ms ? sel._ms.values() : [...sel.selectedOptions].map((o) => o.value).filter((v) => v !== "")),
    set: (sel, v) => enhance(sel).set(v),
  };
})();
