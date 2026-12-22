const estado = document.getElementById("estado")!;
navigator.mediaDevices.getUserMedia({ audio: true }).then(
  (s) => { s.getTracks().forEach((t) => t.stop()); estado.textContent = "Listo. Cierra esta pestaña y empieza la grabación de nuevo desde el panel."; },
  () => { estado.textContent = "Chrome no dio el permiso. Actívalo en los ajustes de sitio de la extensión, o graba con notas escritas."; },
);
export {};
