#!/usr/bin/env python3
"""Deploy using private configuration; keep Azure output in local private logs."""
import argparse, json, os, re, subprocess, sys, time
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
def run(args, logdir, label, parse=False):
    result = subprocess.run(['az', *args], text=True, capture_output=True)
    (logdir / (label + '.log')).write_text(result.stdout + '\n' + result.stderr)
    if result.returncode:
        raise RuntimeError(f'{label} failed; inspect private deployment logs.')
    return json.loads(result.stdout) if parse else result.stdout

def deploy(config_path, tag, stage):
    config = json.loads(config_path.read_text())
    for key in ['subscriptionId','resourceGroup','prefix','ownerTokenHash','sessionSecret']:
        if not config.get(key): raise ValueError(f'Missing private configuration field: {key}')
    if not re.fullmatch(r'[a-z][a-z0-9-]{2,17}', config['prefix']): raise ValueError('Use a lowercase resource prefix of 3–18 characters.')
    if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_.-]{0,79}', tag): raise ValueError('Invalid image tag.')
    private = config_path.parent
    private.mkdir(parents=True, exist_ok=True)
    logdir = private / 'logs'; logdir.mkdir(exist_ok=True)
    common = ['--subscription', config['subscriptionId'], '--resource-group', config['resourceGroup']]
    run(['group','show',*common,'--query','properties.provisioningState','--output','json'],logdir,'target',True)
    metadata_path = private / 'azure-resources.json'
    if stage in ['all','core']:
        print('Provisioning development infrastructure…',flush=True)
        parameters={'prefix':{'value':config['prefix']}}
        if config.get('location'): parameters['location']={'value':config['location']}
        if config.get('cosmosLocation'): parameters['cosmosLocation']={'value':config['cosmosLocation']}
        parameter_path=private/'core.parameters.json'; parameter_path.write_text(json.dumps({'parameters':parameters}))
        deployment=run(['deployment','group','create',*common,'--name','life-core','--template-file',str(ROOT/'infra/core.bicep'),'--parameters','@'+str(parameter_path),'--output','json'],logdir,'core',True)
        metadata={key:value['value'] for key,value in deployment['properties']['outputs'].items()}
        metadata_path.write_text(json.dumps(metadata,indent=2))
        if stage=='core': return
    else:
        if metadata_path.exists(): metadata=json.loads(metadata_path.read_text())
        else:
            deployment=run(['deployment','group','show',*common,'--name','life-core','--output','json'],logdir,'core-read',True)
            metadata={key:value['value'] for key,value in deployment['properties']['outputs'].items()}
    # The checked-in manifest is the single source for app storage. Incremental deployment retains retired data.
    catalog=json.loads((ROOT/'web-app/modules/catalog.json').read_text())
    containers=[app['container'] for app in catalog if app['id'] != 'life-builder' and app['status'] in ['ready','preview'] and app.get('container')]
    if len(containers) != len(set(containers)) or any(not re.fullmatch(r'[a-z][a-z0-9-]{2,62}', name) or name == 'records' for name in containers):
        raise ValueError('Modules require unique lowercase container names separate from Life Builder records.')
    if containers:
        print('Provisioning registered module containers…',flush=True)
        module_parameters={'cosmosName':{'value':metadata['cosmosName']},'containerNames':{'value':containers}}
        module_path=private/'module.parameters.json'; module_path.write_text(json.dumps({'parameters':module_parameters}))
        run(['deployment','group','create',*common,'--name','life-modules','--template-file',str(ROOT/'infra/modules.bicep'),'--parameters','@'+str(module_path),'--output','json'],logdir,'modules',True)
    print('Building the release image in Azure…',flush=True)
    run(['acr','build','--subscription',config['subscriptionId'],'--registry',metadata['registryName'],'--image','life-builder:'+tag,'--file',str(ROOT/'web-app/Dockerfile'),str(ROOT/'web-app'),'--output','json'],logdir,'image')
    print('Deploying the application…',flush=True)
    parameters={key:{'value':metadata[key]} for key in ['registryName','identityName','environmentName','cosmosEndpoint']}
    parameters.update({key:{'value':config[key]} for key in ['prefix','ownerTokenHash','sessionSecret']})
    parameters['imageTag']={'value':tag}
    for key in ['appPasswordHash','emailConnectionString','emailSenderAddress','emailRecipient','emailTimezone','publicAppUrl']:
        if config.get(key): parameters[key]={'value':config[key]}
    if config.get('location'): parameters['location']={'value':config['location']}
    parameter_path=private/'app.parameters.json'; parameter_path.write_text(json.dumps({'parameters':parameters}))
    deployment=run(['deployment','group','create',*common,'--name','life-app','--template-file',str(ROOT/'infra/app.bicep'),'--parameters','@'+str(parameter_path),'--output','json'],logdir,'app',True)
    output={key:value['value'] for key,value in deployment['properties']['outputs'].items()}
    output['imageTag']=tag; output['deployedAt']=time.strftime('%Y-%m-%dT%H:%M:%SZ',time.gmtime())
    (private/'deployment-result.json').write_text(json.dumps(output,indent=2))
    import urllib.request
    for attempt in range(36):
        try:
            with urllib.request.urlopen(output['url']+'/api/v1/health',timeout=30) as response:
                if json.load(response)['status']=='ok': print('Deployment health verified.',flush=True); return
        except Exception: pass
        time.sleep(10)
    raise RuntimeError('Application health did not become ready; inspect private logs.')
if __name__=='__main__':
    parser=argparse.ArgumentParser(); parser.add_argument('--config',type=Path,required=True); parser.add_argument('--tag',required=True); parser.add_argument('--stage',choices=['all','core','app'],default='all')
    args=parser.parse_args()
    try: deploy(args.config.resolve(),args.tag,args.stage)
    except Exception as error: print(str(error),file=sys.stderr); sys.exit(1)
