#!/usr/bin/env python3
"""Provision Azure-managed sender resources; preserve private recipient/configuration."""
import argparse,json,subprocess,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
def run(args,logs,name):
 result=subprocess.run(['az',*args],capture_output=True,text=True)
 (logs/(name+'.log')).write_text(result.stdout+'\n'+result.stderr)
 if result.returncode:raise RuntimeError(name+' failed; inspect private email setup logs.')
 return json.loads(result.stdout)
def configure(path,recipient):
 config=json.loads(path.read_text());logs=path.parent/'email-logs';logs.mkdir(exist_ok=True)
 if '@' not in recipient or '\n' in recipient:raise ValueError('Use a valid private recipient address.')
 common=['--subscription',config['subscriptionId'],'--resource-group',config['resourceGroup']]
 parameters=path.parent/'email.parameters.json';parameters.write_text(json.dumps({'parameters':{'prefix':{'value':config['prefix']}}}))
 deployment=run(['deployment','group','create',*common,'--name','life-email','--template-file',str(ROOT/'infra/email.bicep'),'--parameters','@'+str(parameters),'--output','json'],logs,'provision')
 values={k:v['value'] for k,v in deployment['properties']['outputs'].items()}
 resource='/subscriptions/'+config['subscriptionId']+'/resourceGroups/'+config['resourceGroup']+'/providers/Microsoft.Communication/communicationServices/'+values['communicationName']
 keys=run(['rest','--method','post','--url','https://management.azure.com'+resource+'/listKeys?api-version=2023-03-31','--output','json'],logs,'keys')
 config.update({'emailConnectionString':'endpoint='+values['communicationEndpoint']+'/;accesskey='+keys['primaryKey'],'emailSenderAddress':values['emailSenderAddress'],'emailRecipient':recipient,'emailTimezone':config.get('emailTimezone','UTC')})
 result=path.parent/'deployment-result.json'
 if result.exists():config['publicAppUrl']=json.loads(result.read_text())['url']
 path.write_text(json.dumps(config,indent=2));path.chmod(0o600)
 (path.parent/'email-resources.json').write_text(json.dumps(values,indent=2))
 print('Azure-managed email sender configured; credentials and recipient remain private.')
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--config',type=Path,required=True);parser.add_argument('--recipient-file',type=Path,required=True);args=parser.parse_args()
 try:configure(args.config.resolve(),args.recipient_file.read_text().strip())
 except Exception as error:print(str(error),file=sys.stderr);sys.exit(1)
