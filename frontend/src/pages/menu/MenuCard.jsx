import { Pencil, Trash2 } from 'lucide-react';

const price = (value) => new Intl.NumberFormat('en-PK', {
  style: 'currency', currency: 'PKR', maximumFractionDigits: 0,
}).format(Number(value || 0));

const MenuCard = ({ item, category, onEdit, onDelete, canEdit }) => (
  <article className="menu-item-card">
    <p className="menu-item-category">{category || 'Uncategorised'}</p>
    <h3>{item.name || 'Untitled food item'}</h3>
    <p className="menu-item-price">{price(item.price ?? item.basePrice)}</p>
    <div className="menu-item-actions">
      <button type="button" className="menu-edit-button" onClick={() => onEdit(item)} disabled={!canEdit}>
        <Pencil size={15} /> Edit
      </button>
      <button type="button" className="menu-delete-button" onClick={() => onDelete(item)} disabled={!canEdit}>
        <Trash2 size={15} /> Delete
      </button>
    </div>
  </article>
);

export default MenuCard;
