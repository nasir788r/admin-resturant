import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search, UtensilsCrossed } from 'lucide-react';
import api from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import MenuCard from './MenuCard';
import MenuModal from './MenuModal';

const field = (record, names) => names.find((name) => record?.[name] !== undefined);
const value = (record, names) => record?.[field(record, names)];
const idOf = (record, key) => record?.[key || field(record, ['id', 'menu_item_id', 'product_id'])];
const priceField = (module) => module?.writableFields?.find((name) => ['price', 'basePrice'].includes(name));
const categoryField = (module) => module?.writableFields?.find((name) => ['categoryId', 'category_id'].includes(name));
const descriptionField = (module) => module?.writableFields?.find((name) => name === 'description');

const MenuManagement = () => {
  const { can } = useAuth();
  const [items, setItems] = useState([]); const [categories, setCategories] = useState([]);
  const [menuModule, setMenuModule] = useState(null); const [loading, setLoading] = useState(true);
  const [error, setError] = useState(''); const [search, setSearch] = useState(''); const [selected, setSelected] = useState('all');
  const [editor, setEditor] = useState(null); const [form, setForm] = useState({}); const [deleting, setDeleting] = useState(null);
  const [newCategory, setNewCategory] = useState(false); const [categoryName, setCategoryName] = useState(''); const [saving, setSaving] = useState(false);
  const canEdit = can('menu', 'edit'); const canCreate = can('menu', 'create');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [modules, menu, categoryData] = await Promise.all([api.get('/modules'), api.get('/menu', { params: { limit: 100 } }), api.get('/categories', { params: { limit: 100 } })]);
      setMenuModule(modules.data.modules.find((entry) => entry.name === 'menu'));
      setItems(menu.data.data || []); setCategories(categoryData.data.data || []);
    } catch (err) { setError(err.response?.data?.message || 'Could not load menu data.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const categoryKey = field(categories[0], ['id', 'category_id']);
  const itemKey = menuModule?.primaryKey?.[0] || field(items[0], ['id', 'menu_item_id', 'product_id']);
  const categoryFor = useCallback((item) => {
    const key = value(item, ['categoryId', 'category_id']);
    const match = categories.find((category) => String(idOf(category, categoryKey)) === String(key));
    return value(match, ['name']) || value(item, ['category', 'categoryName', 'category_name']) || 'Uncategorised';
  }, [categories, categoryKey]);
  const visible = useMemo(() => items.filter((item) => {
    const matchesText = String(item.name || '').toLowerCase().includes(search.trim().toLowerCase());
    return matchesText && (selected === 'all' || String(value(item, ['categoryId', 'category_id'])) === selected);
  }), [items, search, selected]);
  const openEditor = (item = null) => {
    const catField = categoryField(menuModule); const prField = priceField(menuModule); const descField = descriptionField(menuModule);
    setEditor(item || false); setForm(item ? { name: item.name || '', [catField]: value(item, ['categoryId', 'category_id']) || '', [prField]: value(item, ['price', 'basePrice']) ?? '', ...(descField ? { [descField]: item[descField] || '' } : {}) } : { name: '', [catField]: '', [prField]: '', ...(descField ? { [descField]: '' } : {}) });
  };
  const saveItem = async (event) => { event.preventDefault(); setSaving(true); setError(''); try {
    const key = idOf(editor, itemKey); const response = editor ? await api.patch(`/menu/${encodeURIComponent(key)}`, form) : await api.post('/menu', form);
    const saved = response.data.data; setItems((current) => editor ? current.map((item) => String(idOf(item, itemKey)) === String(key) ? saved : item) : [saved, ...current]); setEditor(null);
  } catch (err) { setError(err.response?.data?.message || 'The food item could not be saved.'); } finally { setSaving(false); } };
  const saveCategory = async (event) => { event.preventDefault(); const name = categoryName.trim(); if (!name) return; if (categories.some((category) => String(category.name).toLowerCase() === name.toLowerCase())) { setError('A category with this name already exists.'); return; } setSaving(true); try { const response = await api.post('/categories', { name }); setCategories((current) => [...current, response.data.data]); setNewCategory(false); setCategoryName(''); } catch (err) { setError(err.response?.data?.message || 'The category could not be created.'); } finally { setSaving(false); } };
  const deleteItem = async () => { const key = idOf(deleting, itemKey); setSaving(true); try { await api.delete(`/menu/${encodeURIComponent(key)}`); setItems((current) => current.filter((item) => String(idOf(item, itemKey)) !== String(key))); setDeleting(null); } catch (err) { setError(err.response?.data?.message || 'The food item could not be deleted safely.'); } finally { setSaving(false); } };
  const grouped = selected === 'all' ? categories.map((category) => ({ id: String(idOf(category, categoryKey)), name: category.name, foods: visible.filter((item) => String(value(item, ['categoryId', 'category_id'])) === String(idOf(category, categoryKey))) })).filter((group) => group.foods.length) : [{ id: selected, name: categories.find((item) => String(idOf(item, categoryKey)) === selected)?.name, foods: visible }];
  const prField = priceField(menuModule); const catField = categoryField(menuModule); const descField = descriptionField(menuModule);

  return <div className="page-stack menu-management">
    <header className="menu-management-header"><div><p className="eyebrow">Restaurant administration</p><h1>Menu Management</h1><p>{items.length} food item{items.length === 1 ? '' : 's'} in your menu</p></div><div className="page-actions"><button className="secondary-button" type="button" onClick={() => { setError(''); setNewCategory(true); }} disabled={!canCreate}><Plus size={16} /> Add Category</button><button className="primary-button small" type="button" onClick={() => { setError(''); openEditor(); }} disabled={!canCreate}><Plus size={16} /> Add Food Item</button></div></header>
    <div className="menu-search"><Search size={19} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search food items by name..." aria-label="Search food items" /></div>
    <nav className="menu-category-filters" aria-label="Menu categories"><button className={selected === 'all' ? 'active' : ''} onClick={() => setSelected('all')}>All Categories</button>{categories.map((category) => <button key={idOf(category, categoryKey)} className={selected === String(idOf(category, categoryKey)) ? 'active' : ''} onClick={() => setSelected(String(idOf(category, categoryKey)))}>{category.name}</button>)}</nav>
    {error && <div className="error-box" role="alert">{error}</div>}
    {loading ? <div className="loading-state">Loading food items...</div> : !visible.length ? <div className="menu-empty"><UtensilsCrossed size={29} /><h2>No matching food found</h2><p>Try a different search term or category.</p></div> : <div className="menu-groups">{grouped.map((group) => <section key={group.id}><h2>{selected === 'all' && group.name}</h2><div className="menu-card-grid">{group.foods.map((item) => <MenuCard key={idOf(item, itemKey)} item={item} category={categoryFor(item)} onEdit={openEditor} onDelete={setDeleting} canEdit={canEdit} />)}</div></section>)}</div>}
    {editor !== null && <MenuModal title={editor ? 'Edit Food Item' : 'Add Food Item'} onClose={() => setEditor(null)}><form className="menu-form" onSubmit={saveItem}><label>Food Name<input required value={form.name || ''} onChange={(event) => setForm({ ...form, name: event.target.value })} /></label><label>Category<select required value={form[catField] || ''} onChange={(event) => setForm({ ...form, [catField]: event.target.value })}><option value="">Select category</option>{categories.map((category) => <option key={idOf(category, categoryKey)} value={idOf(category, categoryKey)}>{category.name}</option>)}</select></label><label>Price in PKR<input required min="0" step="0.01" type="number" value={form[prField] || ''} onChange={(event) => setForm({ ...form, [prField]: event.target.value })} /></label>{descField && <label>Description <span>(optional)</span><textarea value={form[descField] || ''} onChange={(event) => setForm({ ...form, [descField]: event.target.value })} /></label>}<div className="menu-modal-actions"><button type="button" className="secondary-button" onClick={() => setEditor(null)}>Cancel</button><button className="primary-button" disabled={saving}>{saving ? 'Saving...' : editor ? 'Save Changes' : 'Add Food Item'}</button></div></form></MenuModal>}
    {newCategory && <MenuModal title="Add Category" onClose={() => setNewCategory(false)}><form className="menu-form" onSubmit={saveCategory}><label>Category Name<input required autoFocus value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="e.g. BBQ & Grills" /></label><div className="menu-modal-actions"><button type="button" className="secondary-button" onClick={() => setNewCategory(false)}>Cancel</button><button className="primary-button" disabled={saving}>{saving ? 'Saving...' : 'Add Category'}</button></div></form></MenuModal>}
    {deleting && <MenuModal title="Delete Food Item" onClose={() => setDeleting(null)}><div className="menu-confirm"><p>Are you sure you want to delete <strong>{deleting.name}</strong>? Items linked to orders will be safely archived instead.</p><div className="menu-modal-actions"><button type="button" className="secondary-button" onClick={() => setDeleting(null)}>Cancel</button><button className="menu-confirm-delete" onClick={deleteItem} disabled={saving}>{saving ? 'Deleting...' : 'Confirm Delete'}</button></div></div></MenuModal>}
  </div>;
};

export default MenuManagement;
