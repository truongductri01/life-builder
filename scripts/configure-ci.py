#!/usr/bin/env python3
"""Configure GitHub OIDC deployment using private configuration and scoped RBAC."""
import argparse,json,subprocess,sys
from pathlib import Path

def run(args,logs,label,stdin=None,parse=False):
    result=subprocess.run(args,input=stdin,capture_output=True,text=True)
    (logs/(label+'.log')).write_text(result.stdout+'\n'+result.stderr)
    if result.returncode:raise RuntimeError(label+' failed; inspect private CI setup logs.')
    return json.loads(result.stdout) if parse else result.stdout.strip()

def configure(path,repo):
    config=json.loads(path.read_text());logs=path.parent/'ci-logs';logs.mkdir(exist_ok=True)
    if len(repo.split('/'))!=2:raise ValueError('Use owner/repository.')
    repo_info=run(['gh','api','repos/'+repo],logs,'repository',parse=True)
    default_subject='repo:'+repo_info['owner']['login']+'@'+str(repo_info['owner']['id'])+'/'+repo_info['name']+'@'+str(repo_info['id'])+':environment:development'
    subject=config.get('githubOidcSubject',default_subject)
    name=config['prefix']+'-deployer'
    apps=run(['az','ad','app','list','--filter',"displayName eq '"+name+"'",'--output','json'],logs,'app-list',parse=True)
    if len(apps)>1:raise RuntimeError('Multiple deployment apps match; resolve the private configuration.')
    app=apps[0] if apps else run(['az','ad','app','create','--display-name',name,'--sign-in-audience','AzureADMyOrg','--output','json'],logs,'app-create',parse=True)
    principals=run(['az','ad','sp','list','--filter',"appId eq '"+app['appId']+"'",'--output','json'],logs,'sp-list',parse=True)
    principal=principals[0] if principals else run(['az','ad','sp','create','--id',app['appId'],'--output','json'],logs,'sp-create',parse=True)
    credential={'name':'github-development','issuer':'https://token.actions.githubusercontent.com','subject':subject,'audiences':['api://AzureADTokenExchange']}
    creds=run(['az','ad','app','federated-credential','list','--id',app['id'],'--output','json'],logs,'federation-list',parse=True)
    existing=next((x for x in creds if x['name']==credential['name']),None)
    if existing and existing.get('subject')!=credential['subject']:
        if existing.get('subject')!='repo:'+repo+':environment:development' or existing.get('issuer')!=credential['issuer']:raise RuntimeError('Existing federation points elsewhere; do not overwrite it.')
        file=path.parent/'github-federation.json';file.write_text(json.dumps(credential))
        run(['az','ad','app','federated-credential','update','--id',app['id'],'--federated-credential-id',existing['id'],'--parameters','@'+str(file),'--output','json'],logs,'federation-update')
    if not existing:
        file=path.parent/'github-federation.json';file.write_text(json.dumps(credential))
        run(['az','ad','app','federated-credential','create','--id',app['id'],'--parameters','@'+str(file),'--output','json'],logs,'federation-create')
    scope='/subscriptions/'+config['subscriptionId']+'/resourceGroups/'+config['resourceGroup']
    run(['az','role','assignment','create','--subscription',config['subscriptionId'],'--assignee-object-id',principal['id'],'--assignee-principal-type','ServicePrincipal','--role','Contributor','--scope',scope,'--output','json'],logs,'role')
    tenant=run(['az','account','show','--subscription',config['subscriptionId'],'--query','tenantId','--output','tsv'],logs,'tenant')
    run(['gh','api','--method','PUT','repos/'+repo+'/environments/development'],logs,'github-environment')
    for key,value in {'AZURE_CLIENT_ID':app['appId'],'AZURE_TENANT_ID':tenant,'AZURE_SUBSCRIPTION_ID':config['subscriptionId'],'LIFE_DEPLOYMENT_JSON':json.dumps(config)}.items():
        run(['gh','secret','set',key,'--repo',repo,'--env','development'],logs,'secret-'+key,stdin=value)
    run(['gh','variable','set','AZURE_DEPLOYMENT_ENABLED','--repo',repo,'--body','true'],logs,'enable')
    (path.parent/'ci-identity.json').write_text(json.dumps({'appId':app['appId'],'objectId':app['id'],'principalId':principal['id'],'tenantId':tenant,'repository':repo},indent=2))
    print('GitHub federated deployment configured with resource-group Contributor access. No client secret created.')
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--config',type=Path,required=True);parser.add_argument('--repo',required=True);args=parser.parse_args()
    try:configure(args.config.resolve(),args.repo)
    except Exception as error:print(str(error),file=sys.stderr);sys.exit(1)
