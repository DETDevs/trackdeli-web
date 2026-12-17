import React from 'react';
import { CapturaAnotada } from '../components/CapturaAnotada';
import { Nota } from '../components/Nota';

export const Capitulo08Compras: React.FC = () => {
  return (
    <>
      <header className="chapter" id="compras">
        <div className="eyebrow">
          <span className="chip">Capítulo 08</span>Compras
        </div>
        <h2 className="chap">
          Compras y <em>facturas del proveedor</em>
        </h2>
        <p className="lede">
          Registrá lo que le comprás a tus proveedores para que tu inventario y tus costos queden al
          día. También podés leer la factura del proveedor desde una foto o un PDF.
        </p>
      </header>

      <section className="step" id="compras-registrar">
        <div className="step-head">
          <div className="step-num">8.1</div>
          <div>
            <h2>Registrar una compra</h2>
            <p>
              Entrá a <span className="ui">Compras</span> y tocá{' '}
              <span className="ui">+ Registrar Compra</span>.
            </p>
          </div>
        </div>
        <CapturaAnotada
          src="compras-01-lista.webp"
          alt="Pantalla Gestión de Compras con totales del período, buscador, filtros, listado de facturas recibidas y acciones por fila"
          width={1440}
          height={810}
          pins={[
            { n: 1, x: 92.9, y: 12.6, w: 10.6, h: 4.9, dir: 'below' },
            { n: 2, x: 57.6, y: 34.2, w: 79.5, h: 6.4, dir: 'above' },
            { n: 3, x: 57.6, y: 63.1, w: 79.5, h: 45.2, dir: 'below' },
            { n: 4, x: 93.8, y: 54.3, w: 6.2, h: 3.8, dir: 'left' },
          ]}
          leyenda={[
            {
              n: 1,
              titulo: '+ Registrar Compra',
              texto: 'Abre el formulario para registrar una compra a mano o leer una factura con foto o PDF.',
            },
            {
              n: 2,
              titulo: 'Buscador y filtros',
              texto: 'Buscá por número de factura o proveedor y filtrá por estado (Recibida o Anulada).',
            },
            {
              n: 3,
              titulo: 'Tabla de compras',
              texto: 'Muestra la fecha, el número de factura del proveedor, los ítems, el total, el estado y quién la registró.',
            },
            {
              n: 4,
              titulo: 'Acciones',
              texto: 'Ver el detalle (ojo), corregir una compra recibida (lápiz) o anularla (X).',
            },
          ]}
        />
        <div className="prose">
          <p>
            Elegí el <span className="ui">Proveedor</span> (si no existe, lo podés crear ahí mismo
            con <span className="ui">+ Nuevo</span>), escribí el{' '}
            <span className="ui">Nº Factura del Proveedor</span> y la{' '}
            <span className="ui">Fecha de Compra</span>. Agregá los productos buscando con{' '}
            <kbd>F2</kbd> con su cantidad y su costo unitario, revisá el total y tocá{' '}
            <span className="ui">Confirmar compra</span> (<kbd>F12</kbd>).
          </p>
        </div>
        <CapturaAnotada
          src="compras-02-formulario.webp"
          alt="Formulario Registrar Nueva Compra con botón Leer factura con foto o PDF, proveedor, número de factura, fecha, tabla de ítems y Confirmar compra"
          width={1440}
          height={810}
          pins={[
            { n: 1, x: 61.3, y: 10.1, w: 14.4, h: 4.2, dir: 'below' },
            { n: 2, x: 50.0, y: 23.1, w: 58.8, h: 11.2, dir: 'left' },
            { n: 3, x: 50.0, y: 63.8, w: 58.8, h: 25.5, dir: 'left' },
            { n: 4, x: 73.4, y: 93.0, w: 13.1, h: 4.9, dir: 'above' },
          ]}
          leyenda={[
            {
              n: 1,
              titulo: 'Leer factura con foto o PDF',
              texto: 'Abre el lector de facturas con IA si tu negocio tiene la función activa.',
            },
            {
              n: 2,
              titulo: 'Datos de la factura',
              texto: 'Proveedor (si lo elegís antes de leer, ayuda a sugerir tus productos), número de factura y fecha.',
            },
            {
              n: 3,
              titulo: 'Ítems de la compra',
              texto: 'Cantidad, costo unitario, subtotal, lote y vencimiento de cada producto.',
            },
            {
              n: 4,
              titulo: 'Confirmar compra',
              texto: 'Guarda la compra y actualiza el inventario. Atajo: F12.',
            },
          ]}
        />
        <Nota tipo="tip">
          Al registrar la compra, el stock de cada producto sube y su costo se actualiza con el
          último costo que pagaste.
        </Nota>
        <Nota tipo="tip">
          Si te equivocás en algo ya registrado, no hace falta anular: mirá la sección{' '}
          <a href="#compras-corregir">8.7, Corregir una compra</a>.
        </Nota>
      </section>

      <section className="step" id="compras-leer">
        <div className="step-head">
          <div className="step-num">8.2</div>
          <div>
            <h2>Leer la factura con una foto o un PDF</h2>
            <p>
              <span className="scope">La activa NEXOL</span> Si tu negocio tiene esta función
              activa, en lugar de escribir línea por línea podés subir la foto o el PDF de la
              factura del proveedor y el sistema arma las líneas por vos.
            </p>
          </div>
        </div>
        <Nota tipo="tip">
          Es una función opcional. Si no la ves, pedile a NEXOL que la active para tu negocio.
        </Nota>
        <div className="prose">
          <p>
            Tocá <span className="ui">Leer factura con foto o PDF</span>, elegí el archivo con{' '}
            <span className="ui">Elegir archivo</span> (foto JPG, PNG o WEBP, o un archivo PDF) o
            arrastralo al recuadro, y esperá unos segundos mientras el sistema lee las líneas (las
            facturas largas tardan un poco más).
          </p>
          <p>
            <span className="scope">Desktop y panel web</span> En el panel web se sube un archivo
            por factura.
          </p>
        </div>
        <CapturaAnotada
          src="compras-03-leer-factura.webp"
          alt="Ventana Leer factura con foto o PDF con zona para arrastrar o elegir archivo, botón Armar factura de varias páginas y Volver al formulario manual"
          width={1440}
          height={810}
          pins={[
            { n: 1, x: 50.0, y: 53.4, w: 58.8, h: 30.4, dir: 'above' },
            { n: 2, x: 55.0, y: 60.7, w: 16.7, h: 4.4, dir: 'below' },
            { n: 3, x: 27.3, y: 73.9, w: 13.3, h: 4.3, dir: 'right' },
          ]}
          leyenda={[
            {
              n: 1,
              titulo: 'Zona de archivo',
              texto: 'Arrastrá el archivo o tocá “Elegir archivo”. Con 1 archivo la lectura arranca de inmediato.',
            },
            {
              n: 2,
              titulo: '+ Armar factura de varias páginas',
              texto: 'Permite subir varias fotos o PDF de una misma factura antes de leer (solo desktop).',
            },
            {
              n: 3,
              titulo: 'Volver al formulario manual',
              texto: 'Regresa al formulario de compra sin perder lo que ya escribiste.',
            },
          ]}
        />
        <Nota tipo="warn">
          La lectura puede equivocarse en un número o en un código. Revisá cantidades, costos y
          totales antes de registrar la compra.
        </Nota>
        <Nota tipo="tip">
          Para una buena lectura: la factura completa dentro de la foto, de frente, con buena luz y
          sin sombras ni reflejos.
        </Nota>
      </section>

      <section className="step" id="compras-varias-paginas">
        <div className="step-head">
          <div className="step-num">8.3</div>
          <div>
            <h2>Factura de varias fotos o páginas</h2>
            <p>
              <span className="scope">Solo desktop</span> Si la factura viene en varias fotos o en
              varios documentos, subilos todos juntos: se leen como una sola factura.
            </p>
          </div>
        </div>
        <div className="facts" style={{ maxWidth: 'none' }}>
          <div className="fact">
            <b>Archivos por factura</b>
            <span>Hasta 6 archivos</span>
          </div>
          <div className="fact">
            <b>Peso máximo</b>
            <span>10 MB por archivo · 12 MB en total</span>
          </div>
          <div className="fact">
            <b>Páginas</b>
            <span>Hasta 5 por PDF · 10 en total</span>
          </div>
          <div className="fact">
            <b>Formatos</b>
            <span>Podés mezclar fotos y PDF</span>
          </div>
        </div>
        <div className="prose">
          <p>
            Usá las flechas para dejar las páginas en orden, quitá las que sobren y tocá{' '}
            <span className="ui">+ Agregar otra página</span> si falta alguna; al final tocá{' '}
            <span className="ui">Leer factura</span>. Todas las páginas juntas cuentan como una sola
            lectura.
          </p>
        </div>
        <CapturaAnotada
          src="compras-04-varias-paginas.webp"
          alt="Lista ordenada de varias páginas de una factura con controles para subir, bajar o quitar páginas, botón Agregar otra página y botón Leer factura"
          width={1440}
          height={810}
          pins={[
            { n: 1, x: 50.0, y: 52.0, w: 56.4, h: 27.6, dir: 'left' },
            { n: 2, x: 73.8, y: 42.5, w: 6.4, h: 3.7, dir: 'left' },
            { n: 3, x: 27.5, y: 70.3, w: 11.4, h: 4.4, dir: 'below' },
            { n: 4, x: 73.7, y: 70.3, w: 9.1, h: 4.4, dir: 'below' },
          ]}
          leyenda={[
            {
              n: 1,
              titulo: 'Lista de páginas',
              texto: 'Muestra el orden (Página 1 de 3, etc.), el nombre y el peso de cada archivo.',
            },
            {
              n: 2,
              titulo: 'Subir, bajar y quitar',
              texto: 'Acomodá las páginas en el orden correcto o quitá una antes de leer.',
            },
            {
              n: 3,
              titulo: '+ Agregar otra página',
              texto: 'Suma más fotos o PDF hasta alcanzar los límites de archivos y peso.',
            },
            {
              n: 4,
              titulo: 'Leer factura',
              texto: 'Envía todas las páginas juntas como una sola lectura.',
            },
          ]}
        />
        <Nota tipo="warn">
          Subí las páginas en orden. Si el orden está mal, las líneas pueden quedar mezcladas.
        </Nota>
      </section>

      <section className="step" id="compras-revision">
        <div className="step-head">
          <div className="step-num">8.4</div>
          <div>
            <h2>Revisar lo que leyó el sistema</h2>
            <p>
              Después de leer, cada línea queda en uno de tres estados:{' '}
              <span className="ui">Listo</span> (ya está unida a tu producto),{' '}
              <span className="ui">Revisar</span> (confirmá si es el producto correcto) o{' '}
              <span className="ui">Falta producto</span> (buscalo en tu inventario o crealo).
            </p>
          </div>
        </div>
        <CapturaAnotada
          src="compras-05-revision.webp"
          alt="Pantalla Revisar factura leída con barra de cuadre en vivo, proveedor, interruptor Costo sin IVA y Costo con IVA, leyenda de estados, líneas leídas y botón Registrar compra"
          width={1440}
          height={810}
          pins={[
            { n: 1, x: 49.8, y: 20.1, w: 67.6, h: 5.2, dir: 'above' },
            { n: 2, x: 75.4, y: 41.6, w: 14.8, h: 4.4, dir: 'left' },
            { n: 3, x: 49.8, y: 51.3, w: 67.6, h: 7.4, dir: 'left' },
            { n: 4, x: 77.2, y: 59.8, w: 12.1, h: 2.4, dir: 'left' },
            { n: 5, x: 79.6, y: 93.2, w: 9.7, h: 4.7, dir: 'above' },
          ]}
          leyenda={[
            {
              n: 1,
              titulo: 'Barra de cuadre',
              texto: 'Compara la suma de las líneas contra el subtotal de la factura (en verde si cuadra, en ámbar si hay diferencia).',
            },
            {
              n: 2,
              titulo: 'Costo sin IVA / Costo con IVA',
              texto: 'Elegí si querés cargar el costo unitario neto o con IVA en las líneas.',
            },
            {
              n: 3,
              titulo: 'Leyenda de estados',
              texto: 'Explica Listo, Revisar y Falta producto. Podés cerrarla con la X y volverla a abrir desde “¿Qué significa cada estado?”.',
            },
            {
              n: 4,
              titulo: 'Líneas pendientes',
              texto: 'Indica cuántas líneas activas todavía necesitan producto.',
            },
            {
              n: 5,
              titulo: 'Registrar compra',
              texto: 'Se habilita cuando cada línea está en “Listo” (o quitada).',
            },
          ]}
        />
        <div className="prose">
          <p>
            Para una línea en <span className="ui">Revisar</span>, el sistema te ofrece hasta tres
            productos parecidos con la pregunta <span className="ui">¿Es este?</span>. Elegí el
            correcto, buscalo vos en el inventario con{' '}
            <span className="ui">Buscar en inventario</span> o creá uno nuevo con{' '}
            <span className="ui">+ Crear producto</span>.
          </p>
          <p>
            Si la factura trae el nombre del proveedor y lo reconoce, lo selecciona solo; si no,
            elegilo vos (o crealo con <span className="ui">+ Crear proveedor</span>) antes de
            registrar.
          </p>
          <p>
            <span className="scope">Desktop y panel web</span> Cuando el producto sugerido coincide,
            ves <span className="ui">Sí, es este</span> en verde. Si el nombre difiere en una
            palabra importante (por ejemplo, <i>corta</i> y <i>larga</i>), el botón es{' '}
            <span className="ui">Elegir este</span> en gris y una caja ámbar dice en qué difieren.
            Si ya le compraste ese producto a ese proveedor, lo indica.
          </p>
        </div>
        <CapturaAnotada
          src="compras-06-es-este.webp"
          alt="Línea en Revisar con dos candidatos: el primero con botón verde Sí, es este y aviso Mismo proveedor, el segundo con botón neutro Elegir este y caja ámbar Difiere: corta / larga"
          width={1440}
          height={810}
          pins={[
            { n: 1, x: 30.0, y: 62.6, w: 26.6, h: 12.8, dir: 'right' },
            { n: 2, x: 30.0, y: 75.4, w: 26.6, h: 10.6, dir: 'right' },
            { n: 3, x: 22.0, y: 83.6, w: 10.6, h: 3.6, dir: 'below' },
            { n: 4, x: 32.2, y: 83.6, w: 8.6, h: 3.6, dir: 'right' },
          ]}
          leyenda={[
            {
              n: 1,
              titulo: 'Sí, es este (verde)',
              texto: 'Coincide en proveedor y medida; confirmación rápida en un clic.',
            },
            {
              n: 2,
              titulo: 'Elegir este (gris) y caja ámbar',
              texto: 'Resalta las palabras que difieren (por ejemplo, “corta / larga”) para que revisés antes de elegirlo.',
            },
            {
              n: 3,
              titulo: 'Buscar en inventario',
              texto: 'Abre el buscador en la misma línea para elegir cualquier otro producto del catálogo.',
            },
            {
              n: 4,
              titulo: '+ Crear producto',
              texto: 'Abre el alta de producto con el nombre, el código y el costo precargados.',
            },
          ]}
        />
        <Nota tipo="warn">
          Cuando veas “Difiere”, compará con cuidado: pueden ser productos distintos.
        </Nota>
      </section>

      <section className="step" id="compras-errores">
        <div className="step-head">
          <div className="step-num">8.5</div>
          <div>
            <h2>Si algo sale mal</h2>
            <p>
              Cuando la lectura falla, el sistema te muestra la causa y qué podés hacer sin perder
              las páginas que ya cargaste.
            </p>
          </div>
        </div>
        <ul className="points">
          <li>
            <b>1. Sin internet</b>
            <span>
              Mensaje: “Para leer una factura necesitás conexión a internet.” Conectá el equipo a
              internet para volver a intentar, o tocá{' '}
              <span className="ui">Registrar la compra a mano</span>.
            </span>
          </li>
          <li>
            <b>2. El servicio de lectura no responde o tardó demasiado</b>
            <span>
              Si pasa de 20 segundos leyendo, aparece un aviso de espera larga (“Está tardando más de
              lo normal”) mientras el sistema sigue intentando, junto a{' '}
              <span className="ui">Cancelar</span>. Si falla, verás mensajes como “La lectura tardó
              más de lo normal. Probá de nuevo. Si la factura es muy larga, subí solo las páginas
              con los productos.”, “Se hicieron muchas lecturas seguidas. Esperá un minuto y probá
              de nuevo.” o “No se encontraron productos en la imagen. Revisá que la factura se vea
              completa y con buena luz, y probá de nuevo.” Tocá{' '}
              <span className="ui">Probar de nuevo</span> para reintentar con los mismos archivos, o{' '}
              <span className="ui">Copiar detalle</span> si necesitás enviar la referencia a
              soporte.
            </span>
          </li>
          <li>
            <b>3. El archivo no es válido</b>
            <span>
              Mensajes: “Formato no soportado. Subí una foto JPG, PNG, WEBP o un archivo PDF.”, “El
              archivo supera el límite de 10 MB.”, “El archivo está vacío.”, “Podés subir hasta 6
              páginas por factura.”, “Los archivos juntos superan el límite total de 12 MB. Quitá
              alguno o reducí su tamaño.” o “La factura es muy larga. Probá subir solo algunas
              páginas.” Revisá el formato, reducí el peso o quitá páginas y volvé a subir.
            </span>
          </li>
          <li>
            <b>4. Función desactivada o límite diario alcanzado</b>
            <span>
              Mensajes: “La lectura de facturas con IA no está activada para tu negocio.”, “La
              lectura con IA no está disponible por ahora. Podés registrar la compra a mano. Avisale
              a NEXOL.” o “Llegaste al límite de lecturas de facturas de hoy.” En estos casos no
              aparece <span className="ui">Probar de nuevo</span>; continuá con{' '}
              <span className="ui">Registrar la compra a mano</span>.
            </span>
          </li>
        </ul>
        <CapturaAnotada
          src="compras-07-error.webp"
          alt="Aviso de error al leer factura cuando tarda más de lo normal, con línea Detalle y Copiar detalle, botón Probar de nuevo y botón Registrar la compra a mano"
          width={1440}
          height={810}
          pins={[
            { n: 1, x: 46.7, y: 33.3, w: 47.0, h: 2.4, dir: 'above' },
            { n: 2, x: 31.2, y: 35.8, w: 16.0, h: 2.2, dir: 'right' },
            { n: 3, x: 27.5, y: 39.9, w: 8.4, h: 3.7, dir: 'below' },
            { n: 4, x: 38.7, y: 39.9, w: 12.8, h: 3.7, dir: 'below' },
          ]}
          leyenda={[
            {
              n: 1,
              titulo: 'Mensaje por causa',
              texto: 'Te indica en español por qué no se pudo leer la factura.',
            },
            {
              n: 2,
              titulo: 'Detalle y Copiar detalle',
              texto: 'Muestra la referencia corta para soporte y copia el detalle completo.',
            },
            {
              n: 3,
              titulo: 'Probar de nuevo',
              texto: 'Reintenta la lectura con el mismo archivo ya cargado.',
            },
            {
              n: 4,
              titulo: 'Registrar la compra a mano',
              texto: 'Vuelve al formulario manual sin perder lo que ya completaste.',
            },
          ]}
        />
        <CapturaAnotada
          src="compras-12-limite-diario.webp"
          alt="Aviso de límite diario de lecturas alcanzado con línea Detalle, Copiar detalle y botón Registrar la compra a mano"
          width={1440}
          height={810}
          pins={[
            { n: 1, x: 39.1, y: 33.3, w: 31.6, h: 2.4, dir: 'above' },
            { n: 2, x: 34.0, y: 35.8, w: 21.3, h: 2.2, dir: 'right' },
            { n: 3, x: 29.7, y: 39.9, w: 12.8, h: 3.7, dir: 'below' },
          ]}
          leyenda={[
            {
              n: 1,
              titulo: 'Mensaje de límite diario',
              texto: 'Te avisa cuando ya usaste todas las lecturas del día; no muestra “Probar de nuevo”.',
            },
            {
              n: 2,
              titulo: 'Detalle y Copiar detalle',
              texto: 'Muestra el código del aviso junto al botón para copiar el detalle.',
            },
            {
              n: 3,
              titulo: 'Registrar la compra a mano',
              texto: 'Te lleva directo al formulario manual para seguir trabajando.',
            },
          ]}
        />
        <div className="prose">
          <p>
            NEXOL define cuántas lecturas por día tiene tu negocio. Cuando llegás al límite, el
            sistema te avisa y podés volver a leer facturas al día siguiente, a partir de la
            medianoche. Mientras tanto, registrá la compra a mano.
          </p>
          <p>
            Si sigue fallando, registrá la compra a mano (<a href="#compras-registrar">8.1</a>).
          </p>
        </div>
      </section>

      <section className="step" id="compras-precios">
        <div className="step-head">
          <div className="step-num">8.6</div>
          <div>
            <h2>Aviso de precios sugeridos por cambio de costo</h2>
            <p>
              <span className="scope">Solo desktop</span> Cuando registrás una compra con proveedor
              y el costo de un producto cambió, el sistema te avisa y te sugiere un precio de venta
              nuevo: el costo nuevo más el margen que tiene configurado ese producto.
            </p>
          </div>
        </div>
        <div className="prose">
          <p>
            El aviso separa los productos en dos grupos:{' '}
            <span className="ui">Cambió el costo con este proveedor</span> (comparado con lo último
            que le pagaste a ese mismo proveedor; vienen marcados) y{' '}
            <span className="ui">Costo anterior de otro proveedor</span> (antes comprabas ese
            producto a otro proveedor; vienen sin marcar porque el costo puede ser distinto sin que
            el precio del mercado haya cambiado).
          </p>
          <p>
            Con <span className="ui">Actualizar seleccionados</span> cambiás el precio solo de los
            productos marcados; <span className="ui">Mantener</span> guarda la compra y deja todos
            los precios como están; <span className="ui">Revisar</span> vuelve a la compra sin
            guardar.
          </p>
        </div>
        <CapturaAnotada
          src="compras-08-precios-sugeridos.webp"
          alt="Ventana Precios sugeridos por cambio de costo dividida en Cambió el costo con este proveedor y Costo anterior de otro proveedor, con etiqueta Cambio grande de costo y botones Revisar, Mantener y Actualizar seleccionados"
          width={1440}
          height={810}
          pins={[
            { n: 1, x: 49.7, y: 42.0, w: 36.2, h: 19.6, dir: 'left' },
            { n: 2, x: 42.3, y: 48.6, w: 15.8, h: 3.2, dir: 'right' },
            { n: 3, x: 49.7, y: 62.6, w: 36.2, h: 19.2, dir: 'left' },
            { n: 4, x: 56.3, y: 76.9, w: 24.3, h: 4.5, dir: 'below' },
          ]}
          leyenda={[
            {
              n: 1,
              titulo: 'Cambió el costo con este proveedor',
              texto: 'Comparado contra tu última compra a ese mismo proveedor; vienen marcados.',
            },
            {
              n: 2,
              titulo: 'Cambio grande de costo: revisalo',
              texto: 'Aviso en ámbar cuando el costo subió o bajó 50 % o más.',
            },
            {
              n: 3,
              titulo: 'Costo anterior de otro proveedor',
              texto: 'Vienen sin marcar para que no cambies precios por error al cambiar de proveedor.',
            },
            {
              n: 4,
              titulo: 'Revisar, Mantener o Actualizar seleccionados',
              texto: 'Elegí si volvés a revisar el costo, si dejás los precios iguales o si aplicás solo los marcados.',
            },
          ]}
        />
        <Nota tipo="tip">
          Si ves “Cambio grande de costo: revisalo” (cambios del 50 % o más), puede ser un error de
          digitación o una presentación distinta (caja o unidad). Tocá{' '}
          <span className="ui">Revisar</span> y corregilo antes de registrar.
        </Nota>
        <Nota tipo="tip">
          Si la compra no tiene proveedor, el aviso compara contra el último costo del producto, como
          siempre.
        </Nota>
      </section>

      <section className="step" id="compras-corregir">
        <div className="step-head">
          <div className="step-num">8.7</div>
          <div>
            <h2>Corregir una compra</h2>
            <p>
              <span className="scope">Desktop y panel web</span> Solo el Encargado puede corregir, y
              solo compras recibidas. Una compra anulada no se corrige.
            </p>
          </div>
        </div>
        <div className="prose">
          <p>
            Podés abrir la corrección desde el ícono de lápiz en la tabla de{' '}
            <span className="ui">Compras</span> o desde el detalle de la compra tocando{' '}
            <span className="ui">Corregir compra</span>. Podés cambiar cantidades y costos, quitar o
            agregar líneas y editar las observaciones. Al guardar, el sistema te pide llenar{' '}
            <span className="ui">Motivo de la corrección *</span> (mínimo 5 caracteres) y confirmar
            con <span className="ui">Guardar corrección</span> (<kbd>F12</kbd>).
          </p>
        </div>
        <CapturaAnotada
          src="compras-09-detalle.webp"
          alt="Detalle de compra recibida y corregida con tabla de productos ingresados, sección Historial de correcciones y botón Corregir compra"
          width={1440}
          height={810}
          pins={[
            { n: 1, x: 32.7, y: 84.0, w: 9.7, h: 4.1, dir: 'below' },
            { n: 2, x: 50.0, y: 48.8, w: 43.2, h: 18.0, dir: 'left' },
            { n: 3, x: 50.0, y: 68.7, w: 43.2, h: 16.2, dir: 'right' },
          ]}
          leyenda={[
            {
              n: 1,
              titulo: 'Corregir compra',
              texto: 'Abre esta compra recibida para editarla (solo Encargado).',
            },
            {
              n: 2,
              titulo: 'Detalle de productos ingresados',
              texto: 'Muestra las cantidades, costos unitarios y subtotales vigentes.',
            },
            {
              n: 3,
              titulo: 'Historial de correcciones',
              texto: 'Cada corrección guarda quién la hizo, cuándo, el motivo y cómo estaba antes.',
            },
          ]}
        />
        <CapturaAnotada
          src="compras-10-corregir.webp"
          alt="Formulario Corregir compra con costo anterior, franja Actualizar precio y Mantener, campo Motivo de la corrección y botón Guardar corrección F12"
          width={1440}
          height={810}
          pins={[
            { n: 1, x: 35.6, y: 9.9, w: 30.0, h: 5.0, dir: 'right' },
            { n: 2, x: 50.0, y: 59.9, w: 58.8, h: 4.2, dir: 'left' },
            { n: 3, x: 50.0, y: 84.4, w: 56.8, h: 7.7, dir: 'left' },
            { n: 4, x: 73.2, y: 93.2, w: 13.4, h: 4.7, dir: 'above' },
          ]}
          leyenda={[
            {
              n: 1,
              titulo: 'Corregir compra',
              texto: 'Indica qué factura recibida estás corrigiendo.',
            },
            {
              n: 2,
              titulo: 'Actualizar precio / Mantener',
              texto: 'Si cambiás un costo, decidís línea por línea si actualizás el precio de venta.',
            },
            {
              n: 3,
              titulo: 'Motivo de la corrección *',
              texto: 'Obligatorio (mínimo 5 caracteres). Queda guardado en el historial.',
            },
            {
              n: 4,
              titulo: 'Guardar corrección',
              texto: 'Aplica los cambios y registra el movimiento de ajuste en el kárdex. Atajo: F12.',
            },
          ]}
        />
        <ul className="points">
          <li>
            <b>Qué pasa con el inventario</b>
            <span>
              El stock no se pisa: el sistema agrega un movimiento nuevo de{' '}
              <span className="ui">Corrección de compra</span> en el kárdex con la diferencia. El
              movimiento original no se borra.
            </span>
          </li>
          <li>
            <b>Costo y precio</b>
            <span>
              El costo del producto se actualiza solo si esa es la compra más reciente de ese
              producto. El precio de venta solo cambia si tocás{' '}
              <span className="ui">Actualizar precio</span> en esa línea; en compras viejas conviene{' '}
              <span className="ui">Mantener</span>. Las ventas ya hechas no cambian.
            </span>
          </li>
          <li>
            <b>Pagos</b>
            <span>
              En una compra de contado solo cambia el total; la caja no se toca. En una compra a
              crédito se ajusta la cuenta por pagar y no podés dejar el total por debajo de lo que
              ya abonaste. La condición de pago no se cambia: si estaba mal, anulá la compra y
              registrala de nuevo.
            </span>
          </li>
          <li>
            <b>Límites</b>
            <span>
              Si un producto con lote ya tiene ventas, no se puede cambiar su número de lote ni su
              vencimiento, y la corrección no puede dejar un lote en negativo. En productos sin
              lote, si el negocio no permite stock negativo, la corrección se rechaza cuando no
              alcanza el stock.
            </span>
          </li>
          <li>
            <b>Historial</b>
            <span>Cada corrección guarda quién la hizo, cuándo y cómo estaba antes.</span>
          </li>
        </ul>
        <CapturaAnotada
          src="compras-11-kardex.webp"
          alt="Ventana Kárdex de inventario de un producto mostrando el movimiento Corrección de compra con la diferencia aplicada al stock"
          width={1440}
          height={810}
          caption="En Catálogo → Kárdex de cada producto queda registrada la diferencia sin borrar la compra original."
          pins={[
            { n: 1, x: 38.4, y: 51.7, w: 7.4, h: 5.0, dir: 'left' },
            { n: 2, x: 50.0, y: 55.2, w: 49.6, h: 32.8, dir: 'below' },
            { n: 3, x: 73.1, y: 78.4, w: 4.9, h: 4.4, dir: 'left' },
          ]}
          leyenda={[
            {
              n: 1,
              titulo: 'Corrección de compra',
              texto: 'Movimiento nuevo con la diferencia en unidades respecto a la compra original.',
            },
            {
              n: 2,
              titulo: 'Historial de movimientos',
              texto: 'Muestra compras, ventas y correcciones en orden cronológico con el stock resultante.',
            },
            {
              n: 3,
              titulo: 'Cerrar',
              texto: 'Vuelve a la lista del catálogo.',
            },
          ]}
        />
      </section>
    </>
  );
};
