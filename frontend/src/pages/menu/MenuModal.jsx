import { X } from 'lucide-react';

const MenuModal = ({ children, title, onClose }) => (
  <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
    <section className="menu-modal" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => event.stopPropagation()}>
      <header><h2>{title}</h2><button type="button" className="icon-button" onClick={onClose} aria-label="Close"><X size={17} /></button></header>
      {children}
    </section>
  </div>
);

export default MenuModal;
