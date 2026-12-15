/** The few words Amble adds to upstream's screens, in upstream's four languages. */
import { getCurrentLocale } from "@open-codesign/i18n";

const en = {
  addFiles: "Add files",
  filesAdded: "Files added to the design.",
  sendToChat: "Send to chat",
  memoryTitle: "Memory",
  memoryHint:
    "Notes your agents read before designing. They are kept on the computer running Amble.",
  memoryWorkspace: "This project",
  memoryUser: "Your taste, across projects",
  memorySave: "Save",
  memoryClear: "Clear",
  memorySaved: "Saved.",
  errorTitle: "Error details",
  errorCopy: "Copy details",
  errorCopied: "Copied.",
  errorClose: "Close",
  settingsHint: "Providers, models, language and permissions are in Amble's Settings.",
};

type Key = keyof typeof en;

const tables: Record<string, Record<Key, string>> = {
  en,
  es: {
    addFiles: "Añadir archivos",
    filesAdded: "Archivos añadidos al diseño.",
    sendToChat: "Enviar al chat",
    memoryTitle: "Memoria",
    memoryHint:
      "Notas que tus agentes leen antes de diseñar. Se guardan en el equipo que ejecuta Amble.",
    memoryWorkspace: "Este proyecto",
    memoryUser: "Tu gusto, en todos los proyectos",
    memorySave: "Guardar",
    memoryClear: "Borrar",
    memorySaved: "Guardado.",
    errorTitle: "Detalles del error",
    errorCopy: "Copiar detalles",
    errorCopied: "Copiado.",
    errorClose: "Cerrar",
    settingsHint: "Proveedores, modelos, idioma y permisos están en los Ajustes de Amble.",
  },
  "pt-BR": {
    addFiles: "Adicionar arquivos",
    filesAdded: "Arquivos adicionados ao design.",
    sendToChat: "Enviar ao chat",
    memoryTitle: "Memória",
    memoryHint:
      "Notas que seus agentes leem antes de criar. Ficam no computador que executa o Amble.",
    memoryWorkspace: "Este projeto",
    memoryUser: "Seu gosto, em todos os projetos",
    memorySave: "Salvar",
    memoryClear: "Limpar",
    memorySaved: "Salvo.",
    errorTitle: "Detalhes do erro",
    errorCopy: "Copiar detalhes",
    errorCopied: "Copiado.",
    errorClose: "Fechar",
    settingsHint: "Provedores, modelos, idioma e permissões ficam nas Configurações do Amble.",
  },
  "zh-CN": {
    addFiles: "添加文件",
    filesAdded: "已将文件添加到设计。",
    sendToChat: "发送到聊天",
    memoryTitle: "记忆",
    memoryHint: "代理在设计前会阅读的笔记，保存在运行 Amble 的电脑上。",
    memoryWorkspace: "此项目",
    memoryUser: "你的偏好（跨项目）",
    memorySave: "保存",
    memoryClear: "清除",
    memorySaved: "已保存。",
    errorTitle: "错误详情",
    errorCopy: "复制详情",
    errorCopied: "已复制。",
    errorClose: "关闭",
    settingsHint: "提供商、模型、语言和权限请在 Amble 的设置中调整。",
  },
};

export function ambleText(key: Key): string {
  return (tables[getCurrentLocale()] ?? en)[key];
}
