import { useEffect, useState } from 'react';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:4000').replace(/\/+$/, '');

export default function App() {
  const [todos, setTodos] = useState([]);
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState('medium');
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState('');

  async function fetchTodos() {
    try {
      setError('');
      const res = await fetch(`${API_URL}/api/todos`);
      if (!res.ok) throw new Error(`API returned ${res.status}`);
      const data = await res.json();
      setTodos(data);
    } catch (err) {
      setError(`Could not reach backend at ${API_URL}. Is the backend running? (${err.message})`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchTodos();
  }, []);

  async function handleAdd(e) {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;

    try {
      setError('');
      const res = await fetch(`${API_URL}/api/todos`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: trimmed, priority }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const created = await res.json();
      setTodos((prev) => [created, ...prev]);
      setTitle('');
    } catch (err) {
      setError(`Failed to add task: ${err.message}`);
    }
  }

  async function handleToggle(todo) {
    try {
      setError('');
      const res = await fetch(`${API_URL}/api/todos/${todo.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ completed: !todo.completed }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const updated = await res.json();
      setTodos((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch (err) {
      setError(`Failed to update task: ${err.message}`);
    }
  }

  async function handleSaveEdit(id) {
    const trimmed = editTitle.trim();
    if (!trimmed) return;

    try {
      setError('');
      const res = await fetch(`${API_URL}/api/todos/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: trimmed }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const updated = await res.json();
      setTodos((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
      setEditingId(null);
    } catch (err) {
      setError(`Failed to rename task: ${err.message}`);
    }
  }

  async function handleDelete(id) {
    try {
      setError('');
      const res = await fetch(`${API_URL}/api/todos/${id}`, { method: 'DELETE' });
      if (!res.ok && res.status !== 204) throw new Error(`HTTP ${res.status}`);
      setTodos((prev) => prev.filter((t) => t.id !== id));
    } catch (err) {
      setError(`Failed to delete task: ${err.message}`);
    }
  }

  const completedCount = todos.filter((t) => t.completed).length;
  const visibleTodos = todos.filter((t) => {
    if (filter === 'active') return !t.completed;
    if (filter === 'completed') return t.completed;
    return true;
  });

  return (
    <div className="page">
      <div className="glow" aria-hidden="true" />
      <main className="card">
        <header className="header">
          <div>
            <h1>FocusList</h1>
            <p className="sub">Simple full-stack task tracker</p>
          </div>
          <div className="counter">
            <span>{completedCount}</span> / {todos.length} done
          </div>
        </header>

        <form className="add-form" onSubmit={handleAdd}>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="What needs to get done?"
            maxLength={240}
          />
          <select value={priority} onChange={(e) => setPriority(e.target.value)}>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <button type="submit" className="btn-add">
            Add
          </button>
        </form>

        <div className="tabs">
          {['all', 'active', 'completed'].map((tab) => (
            <button
              key={tab}
              type="button"
              className={`tab ${filter === tab ? 'active' : ''}`}
              onClick={() => setFilter(tab)}
            >
              {tab[0].toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>

        {error && <div className="error-box">{error}</div>}

        {loading ? (
          <p className="empty">Loading tasks...</p>
        ) : visibleTodos.length === 0 ? (
          <p className="empty">No tasks here yet. Add one above.</p>
        ) : (
          <ul className="list">
            {visibleTodos.map((todo) => (
              <li key={todo.id} className={`item ${todo.completed ? 'done' : ''}`}>
                <button
                  type="button"
                  className="checkbox"
                  onClick={() => handleToggle(todo)}
                  aria-label="Toggle task"
                >
                  {todo.completed ? '✓' : ''}
                </button>

                {editingId === todo.id ? (
                  <div className="edit-row">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveEdit(todo.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      autoFocus
                    />
                    <button
                      type="button"
                      className="btn-sm"
                      onClick={() => handleSaveEdit(todo.id)}
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <span
                    className="title"
                    onDoubleClick={() => {
                      setEditingId(todo.id);
                      setEditTitle(todo.title);
                    }}
                  >
                    {todo.title}
                  </span>
                )}

                <span className={`prio prio-${todo.priority}`}>{todo.priority}</span>

                <div className="actions">
                  {editingId !== todo.id && (
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => {
                        setEditingId(todo.id);
                        setEditTitle(todo.title);
                      }}
                    >
                      Edit
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-btn danger"
                    onClick={() => handleDelete(todo.id)}
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
