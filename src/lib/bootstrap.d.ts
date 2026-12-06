declare module 'bootstrap/js/dist/modal' {
  class Modal {
    static getOrCreateInstance(element: Element): Modal
    show(): void
    hide(): void
  }
  export default Modal
}
