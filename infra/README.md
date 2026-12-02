# The SRCA network

`vpc.yaml` describes the network the live site actually runs on. It is not a
proposal — it was imported into a real CloudFormation stack, and CloudFormation
confirms the file and the running network are identical.

- Stack name: `srca-network`
- Region: `us-east-2`
- Status: `UPDATE_COMPLETE`, drift `IN_SYNC` on all 11 resources
- Termination protection: on

## Why this file was rewritten

The first version of this template (PR #89) proposed building a new network from
scratch. By then the network already existed — it was created by hand when the
site was first deployed. Running the original template would have built a second
VPC with the same name and the same `10.20.0.0/16` address range, containing
nothing, and the live site would have stayed where it was.

So the template was rewritten to describe what is really there, and then
imported. Nothing was created, changed, or deleted: the import change set
contained 11 changes and every one of them was the action `Import`.

Two differences from the original proposal are worth knowing:

- **The app security group uses port 80, not 8080.** The original template
  assumed 8080. The load balancer really does forward to port 80.
- **There is no NAT gateway.** This was a deliberate cost decision. A NAT
  gateway costs roughly $33 a month, which is the largest single line item this
  project would have. The consequence is that the app servers sit in the public
  subnets with public IP addresses, reachable only through the load balancer's
  security group. The database is in the private subnets and is not reachable
  from the internet.

## What the stack manages

| Resource | ID |
| --- | --- |
| VPC `srca-vpc` | `vpc-0df2a59c9ad8eec58` |
| Internet gateway `srca-igw` | `igw-05c47c6e6b8875fc8` |
| Public subnet A (`us-east-2a`) | `subnet-0237d6a9db7dc6e6e` |
| Public subnet B (`us-east-2b`) | `subnet-0a369b01812885e3d` |
| Private subnet A (`us-east-2a`) | `subnet-0b549f3c46696f607` |
| Private subnet B (`us-east-2b`) | `subnet-0eaf18f8ab93d0a7d` |
| Public route table | `rtb-00638ff7f875ae33b` |
| Private route table | `rtb-01b97db991116dba2` |
| Load balancer security group | `sg-001a3535147a5a386` |
| App security group | `sg-0bcafcd26b65bfde5` |
| Database security group | `sg-0f37d4b6e3c2a458a` |

## What the stack does NOT manage

CloudFormation cannot import these resource types, so they exist and work but
sit outside the stack:

- the internet gateway's attachment to the VPC
- the routes inside the route tables (public subnets reach the internet gateway;
  the private route table has no default route, by design)
- the subnet-to-route-table associations

The Beanstalk environment's own security group (`awseb-...`) is intentionally
left out too, because Elastic Beanstalk owns and manages it.

Every resource carries `DeletionPolicy: Retain` and `UpdateReplacePolicy:
Retain`, so deleting this stack would hand the resources back rather than
destroy the running site. Termination protection is also on.

## How this was imported

```bash
# 1. A template with no Outputs section (import forbids adding outputs)
sed '/^Outputs:/,$d' vpc.yaml > vpc-import.yaml

# 2. Create the import change set and read it before running it
aws cloudformation create-change-set \
  --stack-name srca-network \
  --change-set-name import-live-vpc \
  --change-set-type IMPORT \
  --template-body file://vpc-import.yaml \
  --resources-to-import file://resources-to-import.json

# 3. Execute only after confirming every action is "Import"
aws cloudformation execute-change-set \
  --stack-name srca-network --change-set-name import-live-vpc

# 4. Add the outputs back as a normal update, then prove it matches reality
aws cloudformation detect-stack-drift --stack-name srca-network
```

## If we ever want the app servers off the public subnets

The private subnets already exist in this VPC, so this does not need a new
network. It needs a NAT gateway, a default route on the private route table,
and the Beanstalk environment pointed at the private subnets with
`AssociatePublicIpAddress` set to false. Budget about $33 a month for the NAT.
