/** Un sistema de pedidos ficticio donde grabar sin riesgo. Se reinicia al recargar. */
interface Pedido { folio: string; cliente: string; producto: string; cantidad: string; referencia: string; urgente: boolean }

const CLIENTES = ["Ferretería Luna", "Escuela Benito Juárez", "Café Tres Ríos", "Taller Mendoza"];
const PRODUCTOS = ["Caja de hojas carta", "Tóner negro", "Paquete de plumas", "Libreta profesional"];
const pedidos: Pedido[] = [
  { folio: "P-1042", cliente: "Café Tres Ríos", producto: "Tóner negro", cantidad: "2", referencia: "OC-77", urgente: false },
  { folio: "P-1041", cliente: "Taller Mendoza", producto: "Paquete de plumas", cantidad: "10", referencia: "OC-31", urgente: true },
];
const vista = document.getElementById("vista")!;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const opciones = (xs: string[]) => `<option value="">Elige</option>` + xs.map((x) => `<option>${x}</option>`).join("");

function pintar() {
  const [, ruta, folio] = location.hash.split("/");
  if (ruta === "nuevo") {
    vista.innerHTML = `<h1>Nuevo pedido</h1><form>
      <label>Cliente<select name="cliente" required>${opciones(CLIENTES)}</select></label>
      <label>Producto<select name="producto" required>${opciones(PRODUCTOS)}</select></label>
      <label>Cantidad<input name="cantidad" type="number" min="1" max="500" required></label>
      <label>Referencia del cliente<input name="referencia" autocomplete="off" required></label>
      <label class="linea"><input type="checkbox" name="urgente">Entrega urgente</label>
      <div><button type="submit">Confirmar pedido</button></div></form>`;
    vista.querySelector("form")!.addEventListener("submit", (e) => {
      e.preventDefault();
      const d = new FormData(e.target as HTMLFormElement);
      const s = (k: string) => String(d.get(k) ?? "");
      const p = { folio: `P-${1041 + pedidos.length}`, cliente: s("cliente"), producto: s("producto"), cantidad: s("cantidad"), referencia: s("referencia"), urgente: d.has("urgente") };
      pedidos.unshift(p);
      location.hash = `#/pedido/${p.folio}`;
    });
  } else if (ruta === "pedido") {
    const p = pedidos.find((x) => x.folio === folio);
    vista.innerHTML = p ? `<h1>Pedido registrado</h1><dl>
      <dt>Folio</dt><dd>${p.folio}</dd><dt>Cliente</dt><dd>${esc(p.cliente)}</dd><dt>Producto</dt><dd>${esc(p.producto)}</dd>
      <dt>Cantidad</dt><dd>${esc(p.cantidad)}</dd><dt>Referencia</dt><dd>${esc(p.referencia)}</dd><dt>Urgente</dt><dd>${p.urgente ? "Sí" : "No"}</dd></dl>
      <a class="boton" href="#/">Volver a pedidos</a>` : `<h1>No existe ese pedido</h1><a class="boton" href="#/">Volver a pedidos</a>`;
  } else {
    vista.innerHTML = `<div class="fila"><h1>Pedidos</h1><a class="boton" href="#/nuevo">Nuevo pedido</a></div>
      <table><thead><tr><th>Folio</th><th>Cliente</th><th>Producto</th><th></th></tr></thead><tbody>${pedidos.map((p) =>
        `<tr><td>${p.folio}</td><td>${esc(p.cliente)}</td><td>${esc(p.producto)}</td><td><button class="claro" data-folio="${p.folio}">Ver</button></td></tr>`).join("")}</tbody></table>`;
    vista.querySelectorAll<HTMLButtonElement>("[data-folio]").forEach((b) => b.addEventListener("click", () => { location.hash = `#/pedido/${b.dataset.folio}`; }));
  }
}
addEventListener("hashchange", pintar);
pintar();
