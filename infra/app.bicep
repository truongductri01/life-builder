targetScope = 'resourceGroup'
param location string = resourceGroup().location
param prefix string
param imageTag string
param registryName string
param identityName string
param environmentName string
param cosmosEndpoint string
@secure()
param ownerTokenHash string
@secure()
param sessionSecret string
@secure()
param appPasswordHash string = ''
@secure()
param emailConnectionString string = ''
@secure()
param emailSenderAddress string = ''
@secure()
param emailRecipient string = ''
param emailTimezone string = 'UTC'
param publicAppUrl string = ''
resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' existing = { name: identityName }
resource registry 'Microsoft.ContainerRegistry/registries@2023-07-01' existing = { name: registryName }
resource environment 'Microsoft.App/managedEnvironments@2024-03-01' existing = { name: environmentName }
resource app 'Microsoft.App/containerApps@2024-03-01' = {
  name: '${prefix}-web'
  location: location
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: { '${identity.id}': {} }
  }
  properties: {
    managedEnvironmentId: environment.id
    configuration: {
      activeRevisionsMode: 'Single'
      ingress: { external: true, targetPort: 3000, transport: 'auto', allowInsecure: false }
      registries: [{ server: registry.properties.loginServer, identity: identity.id }]
      secrets: concat([
        { name: 'owner-hash', value: ownerTokenHash }
        { name: 'session-secret', value: sessionSecret }
      ], empty(appPasswordHash) ? [] : [{ name: 'app-password-hash', value: appPasswordHash }], empty(emailConnectionString) ? [] : [
        { name: 'email-connection', value: emailConnectionString }
        { name: 'email-sender', value: emailSenderAddress }
        { name: 'email-recipient', value: emailRecipient }
      ])
    }
    template: {
      containers: [{
        name: 'web'
        image: '${registry.properties.loginServer}/life-builder:${imageTag}'
        resources: { cpu: json('0.5'), memory: '1Gi' }
        env: concat([
          { name: 'NODE_ENV', value: 'production' }
          { name: 'AZURE_CLIENT_ID', value: identity.properties.clientId }
          { name: 'COSMOS_ENDPOINT', value: cosmosEndpoint }
          { name: 'COSMOS_DATABASE', value: 'life' }
          { name: 'COSMOS_CONTAINER', value: 'records' }
          { name: 'OWNER_TOKEN_HASH', secretRef: 'owner-hash' }
          { name: 'SESSION_SECRET', secretRef: 'session-secret' }
        ], empty(appPasswordHash) ? [] : [{ name: 'APP_PASSWORD_HASH', secretRef: 'app-password-hash' }], empty(emailConnectionString) ? [] : [
          { name: 'EMAIL_CONNECTION_STRING', secretRef: 'email-connection' }
          { name: 'EMAIL_SENDER_ADDRESS', secretRef: 'email-sender' }
          { name: 'DAILY_EMAIL_TO', secretRef: 'email-recipient' }
          { name: 'EMAIL_TIMEZONE', value: emailTimezone }
          { name: 'PUBLIC_APP_URL', value: publicAppUrl }
        ])
        probes: [
          { type: 'Startup', httpGet: { path: '/api/v1/health', port: 3000 }, initialDelaySeconds: 5, periodSeconds: 5, failureThreshold: 30 }
          { type: 'Readiness', httpGet: { path: '/api/v1/health', port: 3000 }, periodSeconds: 10, failureThreshold: 3 }
        ]
      }]
      scale: {
        minReplicas: 0
        maxReplicas: 1
        rules: [{ name: 'http', http: { metadata: { concurrentRequests: '20' } } }]
      }
    }
  }
}
output url string = 'https://${app.properties.configuration.ingress.fqdn}'
output appName string = app.name
output revision string = app.properties.latestRevisionName
