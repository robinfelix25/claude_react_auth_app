import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="auth-card">
      <h1>Welcome, {user?.name}</h1>
      <p>Email: {user?.email}</p>
      <p>You are logged in with a valid access token protected route (`/api/auth/me`).</p>
      <button onClick={handleLogout}>Log out</button>
    </div>
  );
}
