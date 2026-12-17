// Checkbox dropdown on top of a <select multiple>: the select keeps the state (its id, options and selection),
// this draws a button and a list of checkboxes. Every box ticked means "all" – untick what you don't want to see
// (owner, 17 Dec 2026: "untick Gem" instead of ticking everything else). No box ticked shows nothing.
// Changing a box fires "input" and "change" on the select, so code that listens to the select keeps working.
//   MultiSelect.enhance(select)  – once; again after the options changed, to redraw
//   MultiSelect.values(select)   – [] when all are ticked (= no filter), [NONE] when none, else the ticked values
//   MultiSelect.set(select, [values])  – [] or nothing = all ticked
(function () {
  const NONE = "\u0000none"; // matches no item
  const realValues = (sel) => [...sel.options].filter((o) => o.value !== "");
  const valuesOf = (sel) => {
    const opts = realValues(sel), on = opts.filter((o) => o.selected);
    return on.length === opts.length ? [] : on.length === 0 ? [NONE] : on.map((o) => o.value);
  };

  function enhance(sel) {
    if (sel._ms) { sel._ms.refresh(); return sel._ms; }
    sel.multiple = true;
    sel.hidden = true;
    for (const o of [...sel.options]) if (o.value === "") o.remove(); // the old "All" option
    if (!sel.selectedOptions.length) for (const o of sel.options) o.selected = true; // start with all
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
      const bar = document.createElement("div");
      bar.className = "ms-bar";
      for (const [act, text] of [["all", "All"], ["none", "None"]]) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ms-act";
        b.dataset.act = act;
        b.textContent = text;
        bar.appendChild(b);
      }
      pop.appendChild(bar);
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
      const on = opts.filter((o) => o.selected), off = opts.filter((o) => !o.selected);
      btn.textContent = !off.length ? "All"
        : !on.length ? "None"
        : on.length === 1 ? on[0].textContent
        : off.length === 1 ? `All but ${off[0].textContent}`
        : off.length < on.length ? `All but ${off.length}`
        : `${on.length} selected`;
      btn.title = !off.length ? "All – untick what you don't want to see" : `Showing: ${on.map((o) => o.textContent).join(", ") || "nothing"}`;
      btn.classList.toggle("on", off.length > 0);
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
      const act = e.target.dataset?.act;
      if (!act) return;
      for (const o of realValues(sel)) o.selected = act === "all";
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
      values: () => valuesOf(sel),
      set(v) {
        const list = Array.isArray(v) ? v : v ? [v] : [];
        const s = new Set(list);
        for (const o of realValues(sel)) o.selected = !list.length || s.has(o.value);
        refresh();
      },
    };
    refresh();
    return sel._ms;
  }

  window.MultiSelect = {
    NONE,
    enhance,
    values: (sel) => (sel._ms ? sel._ms.values() : valuesOf(sel)),
    set: (sel, v) => enhance(sel).set(v),
  };
})();
