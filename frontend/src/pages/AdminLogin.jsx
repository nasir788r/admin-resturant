import { useState } from "react";
import { useNavigate } from "react-router-dom";
import api from "../api/client";

export default function AdminLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();
  const submit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      await api.post("/admin/auth/login", { email, password });
      await api.get("/admin/auth/me");
      navigate("/", { replace: true });
    } catch (err) {
      setError(err.response?.data?.message || "Could not sign in.");
    } finally {
      setLoading(false);
    }
  };
  return (
    <main className="loading-state">
      <form
        className="panel"
        onSubmit={submit}
        style={{
          width: "min(400px, 90vw)",
          margin: "80px auto",
          display: "grid",
          gap: 14,
        }}>
        <h1>Admin sign in</h1>
        <label>
          Email
          <input
            className="settings-login-input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="username"
          />
        </label>
        <label>
          Password
          <input
            className="settings-login-input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="current-password"
          />
        </label>
        {error && (
          <p className="error-box" role="alert">
            {error}
          </p>
        )}
        <button className="primary-button" disabled={loading}>
          {loading ? "Signing in..." : "Sign in"}
        </button>
      </form>
    </main>
  );
}
