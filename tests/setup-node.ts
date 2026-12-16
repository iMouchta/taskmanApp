// `indexedDB` global antes de que Dexie se importe: Dexie captura la API en su
// propia carga, así que esto tiene que ocurrir en el setup, no en el test.
import "fake-indexeddb/auto";
