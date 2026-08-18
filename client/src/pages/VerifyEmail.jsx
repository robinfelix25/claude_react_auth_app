import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function VerifyEmail() {
  const { token } = useParams();
  const { verifyEmail } = useAuth();
  const [status, setStatus] = useState('verifying');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let cancelled = false;
    verifyEmail(token)
      .then((msg) => {
        if (cancelled) return;
        setStatus('success');
        setMessage(msg);
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus('error');
        setMessage(err.response?.data?.message || 'Verification failed.');
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  return (
    <div className="auth-card">
      <h1>Email verification</h1>
      {status === 'verifying' && <p>Verifying your email...</p>}
      {status === 'success' && <p className="success">{message}</p>}
      {status === 'error' && <p className="error">{message}</p>}
      <p>
        <Link to="/login">Go to login</Link>
      </p>
    </div>
  );
}
