import {siteRoot,HOME} from './common.js';

const storage=browser.storage.local;
const loginId='coursedrop-sign-in';
const testId='coursedrop-test';
const notifications=browser.notifications;

async function send(test,demo=false) {
  if (!notifications)
    throw Error('Firefox notifications are blocked. Allow notifications for CourseDrop to receive alerts.');
  await notifications.create(demo?'coursedrop-demo-login':test?testId:loginId,{
    type:'basic', iconUrl:browser.runtime.getURL('icons/128.png'),
    title:demo?'CourseDrop demo':test?'CourseDrop test notification':'Sign in to NUST LMS',
    message:demo?'The sample session expired. Use Restore demo session to continue.':test?'Sign-in alerts are working. No action is needed.':
      'Your LMS session expired. Click here to sign in and resume course sync.'
  });
}

// Dismissing an alert doesn't re-arm it. Only a verified login, disabling
// reminders or disconnecting ends the current sign-in reminder.
export async function loginRequired(config,demo=false) {
  const storage=demo?browser.storage.session:browser.storage.local;
  if (!config.configured || !config.enabled || !config.notifyLogin) return;
  if ((await storage.get('loginAlert')).loginAlert?.sent) return;
  try {
    await send(false,demo);
    await storage.set({loginAlert:{sent:Date.now()}});
  } catch {
    await storage.set({loginAlert:{blocked:true}});
  }
}
export async function resetLoginAlert(demo=false) {
  const storage=demo?browser.storage.session:browser.storage.local;
  if (!(await storage.get('loginAlert')).loginAlert) return;
  await notifications?.clear(demo?'coursedrop-demo-login':loginId).catch(()=>{});
  await storage.remove('loginAlert');
}
export const testNotification=()=>send(true);
async function clicked(id) {
  if(id==='coursedrop-demo-login'){
    if((await browser.storage.session.get('loginAlert')).loginAlert?.sent)await browser.tabs.create({url:browser.runtime.getURL('options.html?demo=1')});
    await notifications.clear(id);return;
  }
  if(id===testId) { await notifications.clear(id); return; }
  if(id!==loginId)return;
  const {config,loginAlert}=await storage.get(['config','loginAlert']);
  if(config?.configured && loginAlert?.sent) {
    const site=siteRoot(config.site) || HOME;
    await browser.tabs.create({url:site+'my/'});
  }
  await notifications.clear(id);
}
notifications?.onClicked.addListener(clicked);

