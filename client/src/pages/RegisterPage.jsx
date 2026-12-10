import { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AuthLayout, RegisterForm } from '../features/auth/index.js';

export default function RegisterPage() {
  const navigate = useNavigate();

  useEffect(() => {
    document.title = 'Create account · DevFlow';
  }, []);

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start organizing projects with your team."
      footer={
        <>
          Already have an account? <Link to="/login">Sign in</Link>
        </>
      }
    >
      <RegisterForm onSuccess={({ email }) => navigate('/login', { state: { registered: true, email } })} />
    </AuthLayout>
  );
}
