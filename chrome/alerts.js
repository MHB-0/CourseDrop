import {siteRoot,HOME} from './common.js';

const storage=chrome.storage.local;
const loginId='coursedrop-sign-in';
const testId='coursedrop-test';
const notifications=chrome.notifications;

async function send(test) {
  if (!notifications || await notifications.getPermissionLevel()!=='granted')
    throw Error('Chrome notifications are blocked. Allow notifications for CourseDrop to receive alerts.');
  await notifications.create(test?testId:loginId,{
    type:'basic', iconUrl:chrome.runtime.getURL('icons/128.png'),
    title:test?'CourseDrop test notification':'Sign in to NUST LMS',
    message:test?'Sign-in alerts are working. No action is needed.':
      'Your LMS session expired. Click here to sign in and resume course sync.',
    requireInteraction:!test,
    ...(test?{}:{buttons:[{title:'Open LMS'}]})
  });
}

// Dismissing an alert doesn't re-arm it. Only a verified login, disabling
// reminders or disconnecting ends the current sign-in reminder.
export async function loginRequired(config) {
  if (!config.configured || !config.enabled || !config.notifyLogin) return;
  if ((await storage.get('loginAlert')).loginAlert?.sent) return;
  try {
    await send(false);
    await storage.set({loginAlert:{sent:Date.now()}});
  } catch {
    await storage.set({loginAlert:{blocked:true}});
  }
}
export async function resetLoginAlert() {
  if (!(await storage.get('loginAlert')).loginAlert) return;
  await notifications?.clear(loginId).catch(()=>{});
  await storage.remove('loginAlert');
}
export const testNotification=()=>send(true);
async function clicked(id) {
  if(id===testId) { await notifications.clear(id); return; }
  if(id!==loginId)return;
  const {config,loginAlert}=await storage.get(['config','loginAlert']);
  if(config?.configured && loginAlert?.sent) {
    const site=siteRoot(config.site) || HOME;
    await chrome.tabs.create({url:site+'my/'});
  }
  await notifications.clear(id);
}
notifications?.onClicked.addListener(clicked);
notifications?.onButtonClicked.addListener(clicked);
