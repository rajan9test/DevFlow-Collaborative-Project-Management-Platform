import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Alert } from '../shared/ui/index.js';
import { AuthLayout, LoginForm } from '../features/auth/index.js';

export default function LoginPage() {
  const location = useLocation();
  const registered = Boolean(location.state?.registered);
  const prefillEmail = location.state?.email || '';
  const [signedInUser, setSignedInUser] = useState(null);
  const successRef = useRef(null);

  useEffect(() => {
    document.title = 'Sign in · DevFlow';
  }, []);

  useEffect(() => {
    if (signedInUser) successRef.current?.focus();
  }, [signedInUser]);

  if (signedInUser) {
    const name = signedInUser.user?.name;
    return (
      <AuthLayout title="You're signed in">
        <div ref={successRef} tabIndex={-1} className="auth-success">
          <Alert variant="success" title={name ? `Welcome back, ${name}!` : 'Welcome back!'}>
            Your session is active.
          </Alert>
          <Link className="button button--primary button--block" to="/">
            Continue to DevFlow
          </Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Sign in to DevFlow"
      subtitle="Welcome back. Enter your details to continue."
      footer={
        <>
          New to DevFlow? <Link to="/register">Create an account</Link>
        </>
      }
    >
      {registered && (
        <Alert variant="success" title="Account created">
          Sign in with your new password to get started.
        </Alert>
      )}
      <LoginForm defaultEmail={prefillEmail} autoFocusPassword={registered} onSuccess={setSignedInUser} />
    </AuthLayout>
  );
}
