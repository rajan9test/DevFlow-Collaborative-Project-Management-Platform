import {useCallback,useEffect,useState} from 'react';
import {Link} from 'react-router-dom';
import {getStoredToken} from '../../lib/api.js';
import {getOnboarding,updateOnboardingDismissal} from './api.js';
import './onboarding.css';
export default function OnboardingPage(){
 const signedIn=Boolean(getStoredToken());
 const [state,setState]=useState(null),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState('');
 const loadState=useCallback(async()=>{setLoading(true);setError('');try{setState(await getOnboarding());}catch(e){setError(e.message);}finally{setLoading(false);}},[]);
 useEffect(()=>{loadState();},[loadState]);
 async function setDismissed(dismissed){setSaving(true);setError('');try{await updateOnboardingDismissal(dismissed);await loadState();}catch(e){setError(e.message);}finally{setSaving(false);}}
 return <main className="onboarding-shell"><nav className="onboarding-nav" aria-label="Main navigation"><Link className="brand" to={signedIn?'/dashboard':'/'}>◈ DevFlow</Link><div className="actions">{signedIn&&<Link to="/dashboard">Dashboard</Link>}<Link to="/">Back to home</Link></div></nav>
 <section className="onboarding-content" aria-labelledby="onboarding-title"><p className="eyebrow">YOUR WORKSPACE</p><h1 id="onboarding-title">Getting started</h1><p className="onboarding-intro">A few steps help your team get the most out of DevFlow. You can leave this page whenever you like.</p>
 {loading&&<p role="status">Loading your workspace progress…</p>}
 {!loading&&error&&<div className="onboarding-message" role="alert"><p>{error}</p><p>Already have an account? <Link to="/login?next=/onboarding">Sign in</Link>.</p><button className="secondary button" onClick={loadState}>Try again</button></div>}
 {!loading&&!error&&state?.completed&&<div className="onboarding-message" role="status"><h2>You’re all set</h2><p>Your workspace already has an organization, a project, and teammates.</p><div className="actions"><Link className="primary button" to="/dashboard">Open dashboard →</Link><Link className="secondary button" to="/organizations/new">Workspaces &amp; projects</Link><Link className="secondary button" to="/projects/new">Create another project</Link></div></div>}
 {!loading&&!error&&state?.dismissed&&!state.completed&&<div className="onboarding-message"><h2>Checklist paused</h2><p>Your progress is saved. Resume whenever you’re ready.</p><button className="primary button" disabled={saving} onClick={()=>setDismissed(false)}>{saving?'Resuming…':'Resume checklist'}</button></div>}
 {!loading&&!error&&!state?.dismissed&&!state?.completed&&<><ol className="checklist" aria-label="Workspace setup checklist">{state.steps.filter(step=>!step.completed).map(step=><li className={`checklist-step${step.completed?' is-complete':''}`} key={step.id}><span className="step-indicator" aria-hidden="true">{step.completed?'✓':''}</span><div className="step-copy"><h2>{step.title}</h2><p>{step.description}</p>{!step.completed&&<Link className="step-link" to={step.href}>Get started →</Link>}</div><span className="step-status">{step.completed?'Complete':'Next step'}</span></li>)}</ol><button className="secondary button dismiss-button" disabled={saving} onClick={()=>setDismissed(true)}>{saving?'Saving…':'Dismiss for now'}</button></>}
 </section></main>;
}
